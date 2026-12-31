// Shared-home locks need explicit operator confirmation: local silence cannot prove a remote holder exited.
import { readdirSync, statSync } from 'node:fs'
import { readdir } from 'node:fs/promises'
import { createConnection } from 'node:net'
import { hostname } from 'node:os'
import { join } from 'node:path'
import process from 'node:process'
import {
  acquireCerudendInstanceLock,
  CERUDEND_LOCK_FILE_NAME,
  type CerudendInstanceLockHooks
} from './cerudend-instance-lock'
import {
  parseCerudendInstanceLockRecord,
  type CerudendLockRecord
} from './cerudend-instance-lock-record'
import { readBoundedLockFile } from './cerudend-instance-lock-reclaim'
import {
  currentCerudendPeerMachine,
  cerudendLockHolderLocality,
  type CerudendPeerMachine
} from './cerudend-lock-holder-locality'
import {
  CERUDEND_LOCK_FRESH_MS,
  cerudendLockPeer,
  cerudendLockSelf
} from './cerudend-lock-clone-machine'
import {
  sameBootForeignNamespaceRefusal,
  type CerudendEndedNamespaceReclaimHooks
} from './cerudend-lock-ended-pid-namespace'
import { cerudendDataRootIsOnLocalDisk } from './cerudend-data-root-locality'
import { hasErrorCode } from '../../daemon/endpoint/identity/daemon-process-inspection'
import { resolveUserDataPath } from '../host-runtime/cerudend-app-paths'
import { readRuntimeMetadata } from '../../runtime/rpc/server/runtime-metadata'
import {
  RUNTIME_SOCKET_NAME_REGEX,
  runtimeSocketDirs
} from '../../runtime/rpc/server/runtime-rpc-socket-metadata'
import {
  CERUDEND_RECLAIM_STALE_LOCK_FLAG,
  CERUDEND_STALE_LOCK_DATA_ROOT_FLAG,
  CERUDEND_STALE_LOCK_EXPECT_NONCE_FLAG,
  CERUDEND_STALE_LOCK_RECLAIM_EXIT_CODES,
  type CerudendReclaimHintRuntime,
  type CerudendStaleLockEvidence,
  type CerudendStaleLockReclaimStatus
} from '../../../shared/remote-runtime/cerudend-lifecycle/cerudend-stale-lock-reclaim'

const ENDPOINT_PROBE_TIMEOUT_MS = 1_500

/** Silent requires OS-confirmed absence of a listener; errors leave ownership unknown. */
export type CerudendEndpointProbe = 'answers' | 'silent' | 'unknown'

export type CerudendStaleLockReclaimHooks = CerudendEndedNamespaceReclaimHooks & {
  now?: () => number
  hostname?: () => string
  bootId?: () => string | null
  linuxPidNs?: () => string | null
  bootStartedAtMs?: () => number | null
  machineIdentity?: () => string | null
  dataRootIsOnLocalDisk?: (dataRoot: string) => boolean
  probeEndpoint?: (endpoint: string) => Promise<CerudendEndpointProbe>
  lockHooks?: CerudendInstanceLockHooks
}

export type CerudendStaleLockReclaimResult = {
  status: CerudendStaleLockReclaimStatus
  exitCode: number
  lockPath: string
  message: string
  evidence?: CerudendStaleLockEvidence
}

export async function reclaimStaleCerudendInstanceLock(
  dataRoot: string,
  options: {
    yes: boolean
    expectNonce?: string
    hintRuntime: CerudendReclaimHintRuntime | null
  },
  hooks: CerudendStaleLockReclaimHooks = {}
): Promise<CerudendStaleLockReclaimResult> {
  const lockPath = join(dataRoot, CERUDEND_LOCK_FILE_NAME)
  const result = (
    status: CerudendStaleLockReclaimStatus,
    message: string,
    evidence?: CerudendStaleLockEvidence
  ): CerudendStaleLockReclaimResult => ({
    status,
    exitCode: CERUDEND_STALE_LOCK_RECLAIM_EXIT_CODES[status],
    lockPath,
    message,
    ...(evidence ? { evidence } : {})
  })
  const contents = readBoundedLockFile(lockPath)
  if (contents === null) {
    // Permission or I/O errors can hide a lock; only absence permits none.
    return lockIsAbsent(lockPath)
      ? result(
          'none',
          `No cerudend instance lock at ${lockPath}. If a start reported a lock in another data ` +
            `root, re-run with ${CERUDEND_STALE_LOCK_DATA_ROOT_FLAG} and the directory it named.`
        )
      : result('refused', `The lock ${lockPath} cannot be read. Check it by hand.`)
  }
  const holder = parseCerudendInstanceLockRecord(contents)
  if (!holder) {
    return result('refused', `The lock ${lockPath} is not a complete record. Check it by hand.`)
  }
  if (options.expectNonce !== undefined && holder.nonce !== options.expectNonce) {
    return result('refused', 'The lock changed after you checked it. Check it again.')
  }
  const peerSelf = currentCerudendPeerMachine(hooks)
  const checked = await checkStaleLock(dataRoot, lockPath, holder, peerSelf, hooks)
  if ('refusal' in checked) {
    return result('refused', `${checked.refusal} Not reclaiming ${lockPath}.`)
  }
  const { evidence } = checked
  const found =
    `${holder.role === 'desktop' ? 'The Ceruden desktop app' : 'cerudend'} pid ${evidence.pid} on ` +
    `host ${evidence.host} took ${lockPath} ${evidence.ageMinutes} minutes ago, in boot ` +
    `${evidence.bootId} (this machine is now in boot ${evidence.currentBootId}), and nothing ` +
    'answers on this machine at its endpoints. The host name and boot checks cannot rule out ' +
    'another machine with the same host name that shares this home.'
  if (!options.yes) {
    return result(
      'eligible',
      `${found}\nMake sure no other machine sharing this home runs Ceruden for this profile, then ` +
        'run the same command again with --yes added.',
      evidence
    )
  }
  try {
    // Normal acquisition rechecks identity and atomically reclaims only this record.
    acquireCerudendInstanceLock(dataRoot, {
      ...hooks.lockHooks,
      reclaimHintRuntime: options.hintRuntime,
      // Also reclaim abandoned reclaimers from earlier boots of this host.
      reclaimConfirmed: (record, role) =>
        role === 'holder'
          ? record.nonce === holder.nonce
          : record.host === holder.host && !!record.bootId && record.bootId !== peerSelf.bootId
    }).release()
  } catch (error) {
    return result('refused', error instanceof Error ? error.message : String(error), evidence)
  }
  return result('reclaimed', `${found}\nReclaimed ${lockPath}. Ceruden can start now.`, evidence)
}

async function checkStaleLock(
  dataRoot: string,
  lockPath: string,
  holder: CerudendLockRecord,
  peerSelf: CerudendPeerMachine,
  hooks: CerudendStaleLockReclaimHooks
): Promise<{ refusal: string } | { evidence: CerudendStaleLockEvidence }> {
  const bootId = peerSelf.bootId ?? null
  // Judge as a normal start does, so "a normal start reclaims it" stays true.
  const self = cerudendLockSelf(peerSelf, (hooks.now ?? Date.now)(), hooks.bootStartedAtMs?.())
  const platform = hooks.platform ?? process.platform
  const peer = cerudendLockPeer(holder, lockPath)
  const dataRootLocal = () =>
    (hooks.dataRootIsOnLocalDisk ?? cerudendDataRootIsOnLocalDisk)(dataRoot)
  const locality = cerudendLockHolderLocality(peer, self, dataRootLocal, platform)
  if (locality === 'local') {
    return {
      refusal:
        'This machine can judge this lock itself, so a normal start reclaims it if its holder exited.'
    }
  }
  if (locality === 'foreign') {
    return { refusal: 'The lock was written by another machine (a different machine id).' }
  }
  const host = (hooks.hostname ?? hostname)()
  if (!holder.host) {
    return {
      refusal: 'The lock does not record which host wrote it (an older cerudend wrote it).'
    }
  }
  if (holder.host !== host) {
    return { refusal: `The lock was written on host ${holder.host}, not this host (${host}).` }
  }
  if (!holder.bootId || !bootId) {
    return { refusal: 'The lock or this machine has no boot id to compare.' }
  }
  const nsRefusal = sameBootForeignNamespaceRefusal(peer, self, dataRoot, dataRootLocal, hooks)
  if (nsRefusal) {
    return nsRefusal
  }
  const now = (hooks.now ?? Date.now)()
  const writtenMs = Math.max(Date.parse(holder.acquiredAt), statOrNull(lockPath)?.mtimeMs ?? now)
  if (!(now - writtenMs >= CERUDEND_LOCK_FRESH_MS)) {
    return { refusal: `The lock is less than ${CERUDEND_LOCK_FRESH_MS / 60_000} minutes old.` }
  }
  const endpoints = await holderEndpoints(dataRoot, holder.pid)
  if (!endpoints) {
    return { refusal: 'The runtime record in the data root cannot be read.' }
  }
  const probe = hooks.probeEndpoint ?? probeCerudendEndpoint
  for (const endpoint of endpoints) {
    const answer = await probe(endpoint)
    if (answer === 'answers') {
      return {
        refusal: `Something on this machine answers at ${endpoint}, so it may still be running.`
      }
    }
    if (answer === 'unknown') {
      return { refusal: `Whether anything answers at ${endpoint} could not be checked.` }
    }
  }
  return {
    evidence: {
      pid: holder.pid,
      host: holder.host,
      bootId: holder.bootId,
      currentBootId: bootId,
      ageMinutes: Math.round((now - writtenMs) / 60_000),
      nonce: holder.nonce
    }
  }
}

/** Null leaves endpoints unverifiable when runtime metadata is unreadable. */
async function holderEndpoints(dataRoot: string, pid: number): Promise<string[] | null> {
  const endpoints = new Set<string>()
  try {
    const metadata = readRuntimeMetadata(dataRoot)
    if (metadata?.pid === pid) {
      for (const transport of metadata.transports ?? []) {
        endpoints.add(transport.endpoint)
      }
    }
    for (const dir of runtimeSocketDirs(dataRoot)) {
      // A long data root relocates the holder's socket; it only listens in a dir this user can read.
      const entries = dir === dataRoot ? readdirSync(dir) : await readdir(dir).catch(() => [])
      entries
        .filter((entry) => RUNTIME_SOCKET_NAME_REGEX.exec(entry)?.[1] === String(pid))
        .forEach((entry) => endpoints.add(join(dir, entry)))
    }
  } catch {
    return null
  }
  return [...endpoints]
}

export function probeCerudendEndpoint(endpoint: string): Promise<CerudendEndpointProbe> {
  let target: { path: string } | { host: string; port: number }
  try {
    const url = /^wss?:\/\//u.test(endpoint) ? new URL(endpoint) : null
    const defaultPort = url?.protocol === 'wss:' ? 443 : 80
    // URL.hostname retains IPv6 brackets, which the socket API rejects.
    target = url
      ? { host: url.hostname.replace(/^\[|\]$/gu, ''), port: Number(url.port || defaultPort) }
      : { path: endpoint }
  } catch {
    return Promise.resolve('unknown')
  }
  return new Promise((resolve) => {
    const socket = createConnection(target)
    const finish = (answer: CerudendEndpointProbe): void => {
      clearTimeout(timer)
      socket.destroy()
      resolve(answer)
    }
    const timer = setTimeout(() => finish('unknown'), ENDPOINT_PROBE_TIMEOUT_MS)
    socket.once('connect', () => finish('answers'))
    socket.once('error', (error: NodeJS.ErrnoException) =>
      finish(error.code === 'ECONNREFUSED' || error.code === 'ENOENT' ? 'silent' : 'unknown')
    )
  })
}

function lockIsAbsent(path: string): boolean {
  try {
    statSync(path)
    return false
  } catch (error) {
    return hasErrorCode(error, 'ENOENT')
  }
}

function statOrNull(path: string): { mtimeMs: number } | null {
  try {
    return statSync(path)
  } catch {
    return null
  }
}

export function printCerudendStaleLockReclaimResult(
  result: CerudendStaleLockReclaimResult,
  json: boolean
): void {
  const output = json ? JSON.stringify(result) : result.message
  ;(json || result.status === 'reclaimed' ? console.log : console.error)(output)
}

export async function runCerudendStaleLockReclaimCommandAndExit(argv: string[]): Promise<never> {
  const args = argv.slice(1)
  const json = args.includes('--json')
  const valueFlags = [CERUDEND_STALE_LOCK_DATA_ROOT_FLAG, CERUDEND_STALE_LOCK_EXPECT_NONCE_FLAG]
  const valueIndexes = valueFlags.map((flag) => args.indexOf(flag)).filter((index) => index !== -1)
  const valueOf = (flag: string): string | undefined => {
    const index = args.indexOf(flag)
    return index === -1 ? undefined : (args[index + 1] ?? '')
  }
  const dataRoot = valueOf(CERUDEND_STALE_LOCK_DATA_ROOT_FLAG) ?? resolveUserDataPath()
  const expectNonce = valueOf(CERUDEND_STALE_LOCK_EXPECT_NONCE_FLAG)
  const unknown = args.filter(
    (arg, index) =>
      !['--yes', '--json', ...valueFlags].includes(arg) && !valueIndexes.includes(index - 1)
  )
  // Reject missing flag values before they can select another data root or nonce.
  const badValue = (value: string | undefined): boolean =>
    value !== undefined && (!value.trim() || value.startsWith('-'))
  if (!dataRoot || badValue(dataRoot) || badValue(expectNonce) || unknown.length) {
    console.error(
      `Usage: cerudend ${CERUDEND_RECLAIM_STALE_LOCK_FLAG} [${CERUDEND_STALE_LOCK_DATA_ROOT_FLAG} <dir>] [${CERUDEND_STALE_LOCK_EXPECT_NONCE_FLAG} <nonce>] [--yes] [--json]`
    )
    process.exit(CERUDEND_STALE_LOCK_RECLAIM_EXIT_CODES.refused)
  }
  const result = await reclaimStaleCerudendInstanceLock(dataRoot, {
    yes: args.includes('--yes'),
    ...(expectNonce !== undefined ? { expectNonce } : {}),
    hintRuntime: { execPath: process.execPath, entry: process.argv[1] }
  })
  printCerudendStaleLockReclaimResult(result, json)
  process.exit(result.exitCode)
}
