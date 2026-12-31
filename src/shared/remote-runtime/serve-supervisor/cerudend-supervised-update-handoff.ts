/** Files the standalone server and its `ceru serve --supervise` parent exchange across a cutover. */
import { join } from 'node:path'
import type { CerudendHealth } from '../cerudend-distribution/cerudend-health-types'

export const CERUDEND_REMOTE_DIRNAME = '.ceruden-remote'
export const CERUDEND_PENDING_ACTIVATION_FILENAME = 'cerudend-pending-activation.json'
export const CERUDEND_UPDATE_NOTICE_FILENAME = 'cerudend-update-notice.json'

/** Version-stable slot files; a newer tarball's full manifest is unknown to an older supervisor. */
export const CERUDEND_TARBALL_CORE_ARTIFACTS: readonly string[] = [
  'cerudend.js',
  'cerudend-server.js',
  'out/cli/index.js',
  'out/package.json',
  'daemon-entry.js',
  '.version',
  '.runtime-node'
]

/** Version-stable slot files for standalone Bun server tarballs (zero pinned Node). */
export const CERUDEND_STANDALONE_TARBALL_CORE_ARTIFACTS: readonly string[] = [
  'cerudend',
  'bin/ceruden-terminal-host',
  'bin/ceruden-sidecar',
  'bin/journal-file-lock',
  'out/cli/index.js',
  'out/package.json',
  'daemon-entry.js',
  '.version',
  '.build-hash'
]

type CerudendServerTarballIdentity = { appVersion: string; cerudendVersion: string; target: string }

export type CerudendServerTarballManifest =
  | (CerudendServerTarballIdentity & { runtime: 'node'; nodeVersion: string })
  | (CerudendServerTarballIdentity & { runtime: 'standalone-bun' })

export type CerudendPendingActivationIntent = {
  schemaVersion: 1
  candidateVersion: string
  candidateAppVersion: string
  buildHash: string
  fromVersion: string
  requestedAt: string
  incumbentPid: number
}

/** Left by the supervisor for whichever server runs next, so a client waiting on `targetVersion` learns it failed. */
export type CerudendUpdateFailureNotice = {
  schemaVersion: 1
  failurePhase: 'install'
  targetVersion: string
  message: string
  failedAt: string
}

export function cerudendPendingActivationPath(userDataPath: string): string {
  return join(userDataPath, CERUDEND_REMOTE_DIRNAME, CERUDEND_PENDING_ACTIVATION_FILENAME)
}

export function cerudendUpdateNoticePath(userDataPath: string): string {
  return join(userDataPath, CERUDEND_REMOTE_DIRNAME, CERUDEND_UPDATE_NOTICE_FILENAME)
}

/** Parses the tarball's `VERSION` file; null means it is not one this build understands. */
export function parseCerudendServerTarballManifest(
  raw: string
): CerudendServerTarballManifest | null {
  const fields = new Map<string, string>()
  for (const line of raw.split(/\r?\n/u)) {
    const match = /^(\S+)\s+(\S.*)$/u.exec(line.trim())
    if (match) {
      // A repeated key is ambiguous about which build this is.
      if (fields.has(match[1])) {
        return null
      }
      fields.set(match[1], match[2].trim())
    }
  }
  const appVersion = fields.get('ceruden')
  const cerudendVersion = fields.get('cerudend')
  const target = fields.get('target')
  const nodeVersion = fields.get('node')
  const runtime = fields.get('runtime')
  if (!appVersion || !cerudendVersion || !target) {
    return null
  }
  if (runtime === undefined && nodeVersion) {
    return { runtime: 'node', appVersion, cerudendVersion, target, nodeVersion }
  }
  return runtime === 'standalone-bun' && nodeVersion === undefined
    ? { runtime, appVersion, cerudendVersion, target }
    : null
}

function parseRecord(raw: string): Map<string, unknown> | null {
  try {
    const parsed: unknown = JSON.parse(raw)
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? new Map(Object.entries(parsed))
      : null
  } catch {
    return null
  }
}

function text(fields: Map<string, unknown>, key: string, pattern = /\S/u): string | null {
  const value = fields.get(key)
  return typeof value === 'string' && pattern.test(value) ? value : null
}

export function parseCerudendPendingActivationIntent(
  raw: string
): CerudendPendingActivationIntent | null {
  const fields = parseRecord(raw)
  if (!fields || fields.get('schemaVersion') !== 1) {
    return null
  }
  const candidateVersion = text(fields, 'candidateVersion', /^\d+\.\d+\.\d+\+[a-f0-9]{12}$/u)
  const candidateAppVersion = text(fields, 'candidateAppVersion')
  const buildHash = text(fields, 'buildHash', /^[a-f0-9]{16}$/u)
  const fromVersion = text(fields, 'fromVersion')
  const requestedAt = text(fields, 'requestedAt')
  const incumbentPid = fields.get('incumbentPid')
  if (
    !candidateVersion ||
    !candidateAppVersion ||
    !buildHash ||
    !fromVersion ||
    !requestedAt ||
    typeof incumbentPid !== 'number' ||
    !Number.isSafeInteger(incumbentPid) ||
    incumbentPid <= 0
  ) {
    return null
  }
  return {
    schemaVersion: 1,
    candidateVersion,
    candidateAppVersion,
    buildHash,
    fromVersion,
    requestedAt,
    incumbentPid
  }
}

/** Set on a foreground server child whose supervisor holds its IPC channel: losing it stops the child. */
export const CERUDEN_SERVE_SUPERVISOR_IPC_ENV = 'CERUDEN_SERVE_SUPERVISOR_IPC'
/** Names the cutover a candidate belongs to; it serves nothing until that cutover commits. */
export const CERUDEN_SERVE_CANDIDATE_TXN_ENV = 'CERUDEN_SERVE_CANDIDATE_TXN'
export const CERUDEND_SUPERVISOR_IPC_VERSION = '1'
const SUPERVISOR_MESSAGE_TYPE = 'ceruden:serve-supervisor'

/** What this build's preflight declares about itself as an update candidate. */
export const CERUDEND_CANDIDATE_COMMIT_PROOF = {
  supervisorIpc: CERUDEND_SUPERVISOR_IPC_VERSION,
  heldIngress: true
} as const

/** False for a build that would serve, or take agent work, before its cutover commits. */
export function cerudendCandidateAwaitsCommit(
  proof: { supervisorIpc: string; heldIngress: boolean } | undefined
): boolean {
  return proof?.supervisorIpc === CERUDEND_SUPERVISOR_IPC_VERSION && proof.heldIngress
}

/** What a bound candidate proves privately to its supervisor before any client can see it. */
export type CerudendCandidateBound = {
  pid: number
  runtimeId: string
  boundEndpoint: string | null
  health: CerudendHealth
}

/** `arm` lets the candidate take the profile, `bound` reports it, `commit` lets it serve. */
export type CerudendSupervisorMessage = { type: typeof SUPERVISOR_MESSAGE_TYPE; txn: string } & (
  | { kind: 'arm' | 'commit' }
  | { kind: 'bound'; bound: CerudendCandidateBound }
)

export function cerudendSupervisorMessage(
  txn: string,
  body: { kind: 'arm' | 'commit' } | { kind: 'bound'; bound: CerudendCandidateBound }
): CerudendSupervisorMessage {
  return { type: SUPERVISOR_MESSAGE_TYPE, txn, ...body }
}

/** Null for anything not addressed to this cutover, so a stale or foreign message cannot advance it. */
export function parseCerudendSupervisorMessage(
  value: unknown,
  txn: string
): CerudendSupervisorMessage | null {
  if (typeof value !== 'object' || value === null) {
    return null
  }
  const fields = new Map<string, unknown>(Object.entries(value))
  if (fields.get('type') !== SUPERVISOR_MESSAGE_TYPE || fields.get('txn') !== txn) {
    return null
  }
  const kind = fields.get('kind')
  if (kind === 'arm' || kind === 'commit') {
    return cerudendSupervisorMessage(txn, { kind })
  }
  const bound = fields.get('bound')
  if (kind !== 'bound' || typeof bound !== 'object' || bound === null) {
    return null
  }
  const {
    pid,
    runtimeId,
    boundEndpoint,
    health
  }: Partial<Record<keyof CerudendCandidateBound, unknown>> = bound
  if (
    typeof pid !== 'number' ||
    typeof runtimeId !== 'string' ||
    (boundEndpoint !== null && typeof boundEndpoint !== 'string') ||
    typeof health !== 'object' ||
    health === null
  ) {
    return null
  }
  return cerudendSupervisorMessage(txn, {
    kind: 'bound',
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: evaluateCerudendActivation validates every health field it trusts before a commit.
    bound: { pid, runtimeId, boundEndpoint, health: health as CerudendHealth }
  })
}
