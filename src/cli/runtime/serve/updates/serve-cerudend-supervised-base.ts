import { readFile, stat } from 'node:fs/promises'
import { basename, dirname, join } from 'node:path'
import { isValidAppVersion } from '../../../../shared/app-lifecycle/identity/app-version'
import { CERUDEND_TEMPLATE_MANIFEST_FILENAME } from '../../../../shared/remote-runtime/cerudend-distribution/cerudend-artifacts'
import {
  CERUDEND_ACTIVATION_FILENAME,
  CERUDEND_ACTIVATION_TRANSACTION_DIRNAME
} from '../../../../main/managed-server/cerudend-serve-update-runtime'
import { SERVE_RUNTIME_ENV } from '../../../../shared/remote-runtime/serve-supervisor/cerudend-local-serve-selection'
import {
  CERUDEND_REMOTE_DIRNAME,
  parseCerudendServerTarballManifest,
  type CerudendServerTarballManifest
} from '../../../../shared/remote-runtime/serve-supervisor/cerudend-supervised-update-handoff'
import { resolveForegroundCerudenExecutable } from '../../ceruden-app-executable'
import { resolveLocalServeRuntime } from '../startup/serve-cerudend-launch'
import { errorMessage } from '../../../../shared/errors/error-message'
import { PACKAGED_APP_ROOT_NAME } from '../supervision/serve-supervisor-relocation'
import type { SupervisedCerudendBootBlocked } from './serve-cerudend-slot-selection'

/** The build a supervised server falls back to: a server tarball, or the Linux desktop package that started it. */
export type SupervisedCerudendBase = {
  kind: 'tarball' | 'package'
  appVersion: string
  runtime: CerudendServerTarballManifest['runtime']
  /** The base's own cerudend; a package unpacks it first, so this runs only when the base must be named or proven. */
  build: () => Promise<{ cerudendVersion: string; dir: string }>
}

export async function readSupervisedCerudendBase(
  appRoot: string,
  userDataPath: string
): Promise<SupervisedCerudendBase | null> {
  try {
    await stat(join(appRoot, 'bin', 'ceruden-ide'))
    const manifest = parseCerudendServerTarballManifest(
      await readFile(join(appRoot, 'VERSION'), 'utf8')
    )
    if (manifest) {
      const build = { cerudendVersion: manifest.cerudendVersion, dir: join(appRoot, 'cerudend') }
      const { appVersion, runtime } = manifest
      return { kind: 'tarball', appVersion, runtime, build: async () => build }
    }
  } catch {
    // Not a server tarball; it may be the desktop package.
  }
  return basename(appRoot) === PACKAGED_APP_ROOT_NAME
    ? readPackageBase(appRoot, userDataPath)
    : null
}

/** Boot selection's read: a package it cannot read blocks and retries, never boots over the record. */
export function readBootBase(
  appRoot: string,
  userDataPath: string
): Promise<SupervisedCerudendBase | SupervisedCerudendBootBlocked | null> {
  return readSupervisedCerudendBase(appRoot, userDataPath).catch((error: unknown) => ({
    kind: 'blocked',
    code: 'cerudend_boot_base_unreadable',
    slot: null,
    retry: true,
    diagnostic: `The installed Ceruden package could not be read, so nothing was started: ${errorMessage(error)}`
  }))
}

/** Throws while the package cannot be read (an install in progress), so a committed slot is never skipped for it. */
async function readPackageBase(
  appRoot: string,
  userDataPath: string
): Promise<SupervisedCerudendBase | null> {
  const pkg: unknown = JSON.parse(await readFile(join(appRoot, 'out', 'package.json'), 'utf8'))
  const appVersion = pkg && typeof pkg === 'object' && 'version' in pkg ? pkg.version : null
  if (typeof appVersion !== 'string' || !isValidAppVersion(appVersion)) {
    throw new Error(`the installed Ceruden package names no valid version (${String(appVersion)}).`)
  }
  const manifest = await readFile(
    join(dirname(appRoot), 'cerudend-template', CERUDEND_TEMPLATE_MANIFEST_FILENAME),
    'utf8'
  ).catch(async (error: unknown) => {
    // Local builds may ship no server, so Electron serves them, unless this profile already took an update.
    if (isMissing(error) && !(await hasActivationState(userDataPath))) {
      return null
    }
    throw error
  })
  if (manifest === null) {
    return null
  }
  const template: unknown = JSON.parse(manifest)
  const named = template && typeof template === 'object' && 'runtime' in template
  return {
    kind: 'package',
    appVersion,
    runtime: named && template.runtime === 'standalone-bun' ? 'standalone-bun' : 'node',
    build: async () => {
      // The package's own server, whatever this profile would choose, so recovery never depends on live state.
      const selection = await resolveLocalServeRuntime({
        executable: resolveForegroundCerudenExecutable(),
        appRoot,
        userDataPath,
        usesMacUpdateHandoff: false,
        env: { ...process.env, [SERVE_RUNTIME_ENV]: 'cerudend' }
      })
      if (selection.kind !== 'cerudend') {
        throw new Error(`the package's server could not be prepared: ${selection.reason}`)
      }
      return {
        cerudendVersion: selection.version,
        dir: dirname(selection.entry || selection.runtime)
      }
    }
  }
}

const isMissing = (error: unknown): boolean =>
  typeof error === 'object' && error !== null && 'code' in error && error.code === 'ENOENT'

/** Unsure is never absent: only a confirmed-missing marker lets the package fall back to Electron. */
async function hasActivationState(userDataPath: string): Promise<boolean> {
  const remote = join(userDataPath, CERUDEND_REMOTE_DIRNAME)
  const markers = [CERUDEND_ACTIVATION_FILENAME, CERUDEND_ACTIVATION_TRANSACTION_DIRNAME]
  const found = await Promise.all(
    markers.map((name) =>
      stat(join(remote, name)).then(
        () => true,
        (error: unknown) => {
          if (isMissing(error)) {
            return false
          }
          throw error
        }
      )
    )
  )
  return found.some(Boolean)
}
