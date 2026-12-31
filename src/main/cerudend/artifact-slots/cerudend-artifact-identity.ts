import { createHash } from 'node:crypto'
import { createReadStream, existsSync } from 'node:fs'
import { access, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { z } from 'zod'
import {
  CERUDEND_MOBILE_WEB_MANIFEST,
  CERUDEND_SERVER_TARGET_FILENAME,
  CERUDEND_VERSION,
  cerudendArtifactFilenames,
  cerudendMobileWebAssetFilenames
} from '../../../shared/remote-runtime/cerudend-distribution/cerudend-artifacts'
import { cerudendStandaloneArtifactFilenames } from '../../../shared/remote-runtime/cerudend-distribution/cerudend-standalone-artifacts'
import {
  COMPAT_SERVER_TARGETS,
  SERVER_TARGETS
} from '../../../shared/node-runtime/node-runtime-pin'
import { cerudendAgentBrowserNativeName } from '../../../shared/remote-runtime/cerudend-distribution/cerudend-agent-browser-name'

/** Hash installed bytes in the build's order; a version marker is not proof of delivery. */
export async function readCerudendArtifactIdentity(directory: string): Promise<string> {
  const hash = createHash('sha256')
  for (const filename of await listCerudendArtifactFilenames(directory)) {
    for await (const chunk of createReadStream(join(directory, filename))) {
      hash.update(chunk)
    }
  }
  return `${CERUDEND_VERSION}+${hash.digest('hex').slice(0, 12)}`
}

/** The installed files the artifact identity covers, in the build's order. */
export async function listCerudendArtifactFilenames(directory: string): Promise<string[]> {
  const pathExists = (filename: string): Promise<boolean> =>
    access(join(directory, filename)).then(
      () => true,
      () => false
    )
  const standaloneBin = (await pathExists('cerudend.exe'))
    ? 'cerudend.exe'
    : (await pathExists('cerudend'))
      ? 'cerudend'
      : null
  if (standaloneBin) {
    if (await pathExists(CERUDEND_SERVER_TARGET_FILENAME)) {
      const target = z
        .enum([...SERVER_TARGETS, ...COMPAT_SERVER_TARGETS])
        .parse((await readFile(join(directory, CERUDEND_SERVER_TARGET_FILENAME), 'utf8')).trim())
      const platform = target.startsWith('win32-')
        ? 'win32'
        : target.startsWith('darwin-')
          ? 'darwin'
          : 'linux'
      const browser = cerudendAgentBrowserNativeName(
        platform,
        target.split('-')[1] ?? '',
        target.endsWith('-musl') ? 'musl' : 'glibc'
      )
      const mobileWebAssets = (await pathExists(CERUDEND_MOBILE_WEB_MANIFEST))
        ? cerudendMobileWebAssetFilenames(
            await readFile(join(directory, CERUDEND_MOBILE_WEB_MANIFEST), 'utf8')
          )
        : null
      const filenames = cerudendStandaloneArtifactFilenames(target, mobileWebAssets)
      if (await pathExists(browser)) {
        filenames.push(browser)
      }
      return filenames
    }
    const exeSuffix = standaloneBin.endsWith('.exe') ? '.exe' : ''
    const candidates = [
      standaloneBin,
      `bin/ceruden-terminal-host${exeSuffix}`,
      `bin/ceruden-sidecar${exeSuffix}`
    ]
    const present = await Promise.all(candidates.map(pathExists))
    return candidates.filter((_, index) => present[index])
  }
  const target = z
    .enum([...SERVER_TARGETS, ...COMPAT_SERVER_TARGETS])
    .parse((await readFile(join(directory, CERUDEND_SERVER_TARGET_FILENAME), 'utf8')).trim())
  const platform = target.startsWith('win32-')
    ? 'win32'
    : target.startsWith('darwin-')
      ? 'darwin'
      : 'linux'
  const browser = cerudendAgentBrowserNativeName(
    platform,
    target.split('-')[1] ?? '',
    target.endsWith('-musl') ? 'musl' : 'glibc'
  )
  const filenames = cerudendArtifactFilenames(
    target,
    cerudendMobileWebAssetFilenames(
      await readFile(join(directory, CERUDEND_MOBILE_WEB_MANIFEST), 'utf8')
    )
  )
  if (existsSync(join(directory, browser))) {
    filenames.push(browser)
  }
  return filenames
}
