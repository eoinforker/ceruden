import { resolveEnvironment } from '../../../shared/remote-runtime/host-store/runtime-environment-store'
import {
  isCerudendUncountedTerminalsDeferral,
  CERUDEND_UPDATE_TERMINALS_RUNNING_CODE
} from '../../../shared/remote-runtime/cerudend-lifecycle/cerudend-managed-runtime'
import {
  getCerudendSshDeployment,
  type KnownRuntimeEnvironment,
  type CerudendSshDeploymentLink
} from '../../../shared/remote-runtime/host-catalog/runtime-environments'
import { getManagedCerudendFenceEnvironmentId } from '../../../shared/remote-runtime/ssh/managed-cerudend-ssh-owner'
import type { ServeReadiness } from '../../server/serve-readiness'
import { computeLocalCerudendBuildHash } from '../install/cerudend-local-build-hash'

import type { CerudendHostTarget } from '../install/cerudend-host-transport'
import type { CerudendActivationRecord } from '../activation/cerudend-activation-record'
import {
  admitConfirmedIncumbent,
  admitCerudendRecordForIntent,
  type CerudendUpdateIntent
} from './cerudend-managed-update-decision'
import {
  type CerudendTerminalCensus,
  UNVERIFIABLE_CERUDEND_TERMINAL_CENSUS
} from '../../../shared/remote-runtime/cerudend-lifecycle/cerudend-terminal-census'
import { probeActiveCerudendReadiness } from '../activation/cerudend-active-readiness'
import {
  resolveCerudendRemoteContext,
  type CerudendRemoteContext
} from '../install/cerudend-remote-context'
import { CERUDEND_INSTALL_MODEL } from '../install/remote-install-model'
import { computeRemoteInstallDir } from '../install/remote-versioned-install'
import {
  getSshConnectionManager,
  getSshTargetRegistryStore
} from '../../ssh/targets/ssh-target-registry'

const CERUDEND_BIND_HOST = '127.0.0.1'

// Pinned slots must fail on absent markers rather than silently use host Node.
const MANAGED_CERUDEND_LEGACY_NODE_PATH = ''

export function requireManagedCerudendInfrastructure() {
  const targetStore = requireManagedCerudendTargetStore()
  const connectionManager = getSshConnectionManager()
  if (!connectionManager) {
    throw new Error(
      'SSH is unavailable on this client; this host’s Ceruden server is unverifiable.'
    )
  }
  return { connectionManager, targetStore, claims: targetStore.getCerudendRuntimeClaims() }
}

export function requireManagedCerudendTargetStore() {
  const targetStore = getSshTargetRegistryStore()
  if (!targetStore) {
    throw new Error('SSH target state is unavailable; this host’s Ceruden server is unverifiable.')
  }
  return targetStore
}

export const WSL_HOST_SERVER_ACTION_MESSAGE =
  'Ceruden runs this server in a WSL distro for you. To stop it, remove the WSL host in Ceruden; to remove the host without contacting its distro, run `ceru environment forget --environment <name> --yes`.'

export async function requireManagedCerudendEnvironment(
  userDataPath: string,
  selector: string
): Promise<{ environment: KnownRuntimeEnvironment; deployment: CerudendSshDeploymentLink }> {
  const environment = await resolveEnvironment(userDataPath, selector)
  const deployment = getCerudendSshDeployment(environment)
  // #49180: a WSL host's server is stopped by removing the host, not by these SSH actions.
  if (environment.cerudendDeployment?.kind === 'wsl') {
    throw new Error(WSL_HOST_SERVER_ACTION_MESSAGE)
  }
  if (!deployment || environment.connectionDependency !== 'ssh-tunnel') {
    throw new Error('This server is not managed through an cerudend SSH deployment.')
  }
  return { environment, deployment }
}

export async function resolveLinkedCerudendContext(
  environment: KnownRuntimeEnvironment,
  deployment: CerudendSshDeploymentLink,
  signal?: AbortSignal
): Promise<CerudendRemoteContext> {
  const { connectionManager, targetStore } = requireManagedCerudendInfrastructure()
  const target = targetStore.getTarget(deployment.sshTargetId)
  if (
    !target ||
    target.generation !== deployment.sshTargetGeneration ||
    getManagedCerudendFenceEnvironmentId(target) !== environment.id
  ) {
    throw new Error('The SSH registration for this host’s Ceruden server is no longer valid.')
  }
  const connection = await connectionManager.connect(target)
  return resolveCerudendRemoteContext(target, connection, signal)
}

export function managedCerudendSlot(
  context: CerudendRemoteContext<CerudendHostTarget>,
  port: number,
  signal?: AbortSignal
) {
  return {
    conn: context.connection,
    host: context.host,
    remoteHome: context.remoteHome,
    nodePath: MANAGED_CERUDEND_LEGACY_NODE_PATH,
    userDataDir: context.userDataDir,
    bindHost: CERUDEND_BIND_HOST,
    port,
    signal
  }
}

export function managedCerudendInstallDir(
  context: CerudendRemoteContext<CerudendHostTarget>,
  version: string
): string {
  return computeRemoteInstallDir(
    CERUDEND_INSTALL_MODEL,
    context.remoteHome,
    version,
    context.host.pathFlavor
  )
}

/** Accept readiness only from the build this client holds. */
export function probeManagedCerudendReadiness(
  context: CerudendRemoteContext<CerudendHostTarget>,
  localCerudendDir: string,
  fullVersion: string,
  signal?: AbortSignal
): Promise<ServeReadiness> {
  return probeActiveCerudendReadiness(
    {
      conn: context.connection,
      host: context.host,
      remoteInstallDir: managedCerudendInstallDir(context, fullVersion),
      signal
    },
    { buildHash: computeLocalCerudendBuildHash(localCerudendDir), fullVersion }
  )
}

export function managedCerudendDeployPolicy(
  context: Pick<CerudendRemoteContext<CerudendHostTarget>, 'activationRecord'>,
  appVersion: string,
  intent: CerudendUpdateIntent,
  /** Update anyway's confirmed incumbent: a build activated since then is refused. */
  confirmed?: { incumbentVersion: string | null }
): {
  census: CerudendTerminalCensus
  recountCensus: () => Promise<CerudendTerminalCensus>
  releaseIncumbentAdmission: () => Promise<void>
  censusRecord: CerudendActivationRecord
  admitRecord: (record: CerudendActivationRecord, candidateVersion: string) => string | null
} {
  // Only the active daemon can count sessions; guessing zero risks restarting live terminals.
  const census: CerudendTerminalCensus = context.activationRecord.active
    ? UNVERIFIABLE_CERUDEND_TERMINAL_CENSUS
    : { liveSessions: 0, startedSinceActivation: 0, daemonProtocolVersion: null }
  return {
    census,
    recountCensus: async () => census,
    releaseIncumbentAdmission: async () => {},
    censusRecord: context.activationRecord,
    // Only the fenced read can reject newer migrated state or rolled-back builds on this unlinked path.
    admitRecord: confirmed
      ? admitConfirmedIncumbent(
          admitCerudendRecordForIntent(intent, appVersion),
          confirmed.incumbentVersion
        )
      : admitCerudendRecordForIntent(intent, appVersion)
  }
}

// Force can override live terminal counts, and an answered uncounted census once the planner proves no daemon is running.
export function isForceableCerudendDeferral(deferral: { code: string; forceable?: true }): boolean {
  return (
    deferral.code === CERUDEND_UPDATE_TERMINALS_RUNNING_CODE ||
    (deferral.forceable === true && isCerudendUncountedTerminalsDeferral(deferral.code))
  )
}
