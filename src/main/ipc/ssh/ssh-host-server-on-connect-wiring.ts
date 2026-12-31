import { getAppEnvironment } from '../../../shared/app-lifecycle/app-environment'
import {
  getManagedCerudendFenceEnvironmentId,
  managedCerudendServerName
} from '../../../shared/remote-runtime/ssh/managed-cerudend-ssh-owner'
import { listEnvironments } from '../../../shared/remote-runtime/host-store/runtime-environment-store'
import { findCerudendMigrationSourceCutoverForTarget } from '../../persistence/migrating-cerudend-catalog/cutover-journals/cerudend-migration-cutover-journal'
import { abandonCerudendConversion } from '../../managed-server/migration/cutover/cerudend-conversion-abandon'
import { retainCerudendMigrationSource } from '../../persistence/migrating-cerudend-catalog/retained-source/cerudend-migration-source-retention'
import { enableMovedCerudendAutomationsForTarget } from '../../persistence/migrating-cerudend-catalog/retained-source/cerudend-migration-moved-automations'
import { hasCerudendTemplate } from '../../cerudend/artifact-slots/cerudend-artifact-materializer'
import { isCerudendHostUnavailableFixableOnHost } from '../../cerudend/diagnostics/cerudend-host-unavailable'
import { managedServerUpdateDeps } from '../../ssh/host-server/managed-server-update-deps'
import { ensureCerudendManagedTunnel } from '../../managed-server/lifecycle/cerudend-managed-tunnel'
import { verifyCerudendManagedServing } from '../../managed-server/lifecycle/cerudend-managed-serving-verify'
import { convertSshTargetToManagedCerudend } from '../../managed-server/lifecycle/cerudend-runtime-conversion'
import {
  cerudendMigrationDestinationFor,
  cerudendServerAutomationEnablerFor,
  cerudendServerFolderCatalogFor,
  cerudendServerRepositoriesFor
} from '../../managed-server/lifecycle/cerudend-runtime-conversion-wiring'
import { createManagedCerudendEnvironment } from '../../managed-server/lifecycle/cerudend-runtime-deployment'
import type { HostServerOnConnectDeps } from '../../ssh/host-server/ssh-host-server-on-connect'
import {
  censusSshHostRelaysBeforeSession,
  relayTerminalsOnConnect
} from '../../ssh/legacy-relay/endpoints/ssh-host-relay-terminals-on-connect'
import { requireManagedCerudendInfrastructure } from '../../managed-server/lifecycle/cerudend-managed-runtime-context'
import { censusHostRelayTerminalsFor } from '../../ssh/legacy-relay/endpoints/ssh-host-relay-census-for-target'
import { setSshHostServerStatus } from '../../ssh/host-server/ssh-host-server-status'
import { trackSshHostServerEvent } from '../../ssh/host-server/ssh-host-server-telemetry'
import { knownSshHostPlatform } from '../../ssh/remote-host/ssh-host-platform-memo'
import { knownCerudendTunnelTransport } from '../../managed-server/lifecycle/cerudend-tunnel-transport-memo'
import { getSshTargetRegistryStore } from '../../ssh/targets/ssh-target-registry'
import { releaseUnreachableCerudendSetup } from '../../managed-server/migration/cutover/cerudend-unreachable-setup-release'
import { broadcastSshState } from './ssh-renderer-broadcast'
import { connectInFlight } from './ssh-connect-attempt-registry'
import { startLegacyRelayBridge } from '../../ssh/legacy-relay/bridge/legacy-relay-bridge-loaded'
import { isBridgeableLease } from '../../ssh/legacy-relay/bridge/legacy-relay-bridge-leases'

export function hostServerOnConnectDeps(userDataPath: string): HostServerOnConnectDeps {
  const registry = getSshTargetRegistryStore()!
  const claims = registry.getCerudendRuntimeClaims()
  const store = registry.getCerudendMigrationSource()
  const appVersion = getAppEnvironment().getVersion()
  const isRegistered = async (environmentId: string): Promise<boolean> =>
    (await listEnvironments(userDataPath)).some((entry) => entry.id === environmentId)
  return {
    // A fence alone may be unfinished setup; only registered servers count.
    managedEnvironmentId: async (target) => {
      const environmentId = getManagedCerudendFenceEnvironmentId(target)
      return environmentId && (await isRegistered(environmentId)) ? environmentId : null
    },
    ensureTunnel: async (environmentId) => {
      await ensureCerudendManagedTunnel(userDataPath, environmentId)
    },
    ensureServing: (environmentId) => verifyCerudendManagedServing(userDataPath, environmentId),
    retainCommittedSource: async (target) => {
      const head = findCerudendMigrationSourceCutoverForTarget(userDataPath, target.id)
      if (head?.phase !== 'destination-committed') {
        return 0
      }
      await retainCerudendMigrationSource(userDataPath, head.migrationId, store)
      // Retry what earlier connects could not reach the server to re-enable.
      const environment = (await listEnvironments(userDataPath)).find(
        (entry) => entry.id === head.destinationEnvironmentId
      )
      return environment
        ? enableMovedCerudendAutomationsForTarget(
            userDataPath,
            target.id,
            cerudendServerAutomationEnablerFor(environment)
          )
        : 0
    },
    hasTemplate: hasCerudendTemplate,
    recordedUnavailable: (target) =>
      target.managedServerUnavailable?.appVersion === appVersion
        ? target.managedServerUnavailable.reason
        : null,
    recordUnavailable: (target, reason) => {
      if (!isCerudendHostUnavailableFixableOnHost(reason)) {
        registry.updateTarget(target.id, { managedServerUnavailable: { reason, appVersion } })
      }
    },
    ...managedServerUpdateDeps(userDataPath),
    isEmptyHost: (target) => {
      // An interrupted empty-host deploy passes its own claim, recorded by its provisioning intent.
      const environmentId = getManagedCerudendFenceEnvironmentId(target)
      return claims.preflight(
        target.id,
        environmentId
          ? { environmentId, recorded: target.cerudendProvisioning !== undefined }
          : undefined
      ).claimable
    },
    relayTerminals: (target) =>
      relayTerminalsOnConnect({
        store,
        targetId: target.id,
        censusHost: async () =>
          censusSshHostRelaysBeforeSession(
            await requireManagedCerudendInfrastructure().connectionManager.connect(target),
            target.id
          )
      }),
    deploy: (target) =>
      createManagedCerudendEnvironment(userDataPath, {
        name: target.cerudendProvisioning?.name ?? managedCerudendServerName(target),
        sshTargetId: target.id
      }),
    convert: async (target, hostProof) => {
      // COMPAT(legacy-relay-bridge): find the panes old relays still run before the tabs remount.
      if (hostProof?.bridged) {
        await startLegacyRelayBridge(target.id)
      }
      const converted = await convertSshTargetToManagedCerudend(userDataPath, {
        sshTargetId: target.id,
        name: managedCerudendServerName(target),
        // The connect's own census already answered; a conversion before any session reuses it.
        censusHost: (host) =>
          hostProof ? Promise.resolve(hostProof) : censusHostRelayTerminalsFor(host)(),
        isBridgedPaneLease: isBridgeableLease,
        // Releasing the direct session here would cancel the connect that requested conversion.
        destinationFor: cerudendMigrationDestinationFor,
        serverRepositoriesFor: cerudendServerRepositoriesFor,
        serverFolderCatalogFor: cerudendServerFolderCatalogFor,
        serverAutomationEnablerFor: cerudendServerAutomationEnablerFor
      })
      // A quiet retry's refusal is not the user's attempt, so it keeps their consent.
      const quiet = connectInFlight.get(target.id)?.quiet?.active === true
      if (converted.outcome === 'converted' || (converted.outcome === 'refused' && !quiet)) {
        // Move-anyway consent covers one attempt; retain it on failure so held-fence verification can resume.
        registry.updateTarget(target.id, { managedServerLeaveBehind: undefined })
      }
      return converted
    },
    abandonDeploy: async (target) => {
      const environmentId =
        getManagedCerudendFenceEnvironmentId(target) ??
        getManagedCerudendFenceEnvironmentId(registry.getTarget(target.id))
      if (environmentId && !(await isRegistered(environmentId))) {
        claims.release(target.id, environmentId)
        await claims.flush()
      }
    },
    hasUnfinishedConversion: (target) => {
      const head = findCerudendMigrationSourceCutoverForTarget(userDataPath, target.id)
      return (
        head !== null &&
        !head.supersedesMigrationId &&
        (head.phase === 'source-fenced' || head.phase === 'destination-staged')
      )
    },
    abandonConversion: async (target) => {
      await abandonCerudendConversion({
        userDataPath,
        store,
        claims,
        targetId: target.id,
        destinationFor: cerudendMigrationDestinationFor
      })
    },
    isFencedBeforeStaging: (target) =>
      findCerudendMigrationSourceCutoverForTarget(userDataPath, target.id)?.phase ===
      'source-fenced',
    releaseUnreachableSetup: (target) =>
      releaseUnreachableCerudendSetup({ userDataPath, claims, targetId: target.id }),
    // Read at report time: a deploy or conversion learns the platform while the decision runs.
    report: (target, event) =>
      trackSshHostServerEvent(
        event,
        knownSshHostPlatform(target.id),
        knownCerudendTunnelTransport(target.id)
      ),
    progress: (target, phase) => {
      // Cancelled decisions keep running; their progress must not revive connection status.
      const attempt = connectInFlight.get(target.id)
      if (!attempt || attempt.quiet?.active) {
        return
      }
      setSshHostServerStatus(target.id, { kind: 'setting-up', phase })
      broadcastSshState(target.id, {
        targetId: target.id,
        status: 'connecting',
        error: null,
        reconnectAttempt: 0
      })
    }
  }
}
