import { encodePairingOffer } from '../../../shared/remote-runtime/pairing/pairing'
import {
  getPreferredPairingOffer,
  type KnownRuntimeEnvironment
} from '../../../shared/remote-runtime/host-catalog/runtime-environments'
import { disconnectRegisteredSshTarget } from '../../ipc/ssh/ssh-session-teardown'
import type { CerudendMigrationDestinationCatalog } from '../migration/cutover/cerudend-migration-cutover-coordinator'
import {
  abortRemoteCerudendMigrationCatalog,
  commitRemoteCerudendMigrationCatalog,
  readRemoteCerudendMigrationCatalogState,
  stageRemoteCerudendMigrationCatalog
} from '../migration/catalog/cerudend-migration-catalog-client'
import {
  listRemoteCerudendRepositories,
  type CerudendServerRepository
} from '../migration/linking/cerudend-server-repositories'
import {
  stageRemoteCerudendMigrationBlobChunk,
  stageRemoteCerudendMigrationSnapshotChunk
} from '../migration/transfers/cerudend-migration-chunk-client'
import { readRemoteCerudendMigrationCapabilities } from '../migration/catalog/cerudend-migration-capabilities-client'
import { abortRemoteCerudendMigrationCatalogByReference } from '../migration/catalog/cerudend-migration-catalog-reference-client'
import {
  enableRemoteCerudendAutomation,
  type EnableServerAutomation
} from '../../persistence/migrating-cerudend-catalog/retained-source/cerudend-migration-moved-automations'
import { censusHostRelayTerminalsFor } from '../../ssh/legacy-relay/endpoints/ssh-host-relay-census-for-target'
import { isBridgeableLease } from '../../ssh/legacy-relay/bridge/legacy-relay-bridge-leases'
import type { CerudendManagedConversionArgs } from './cerudend-runtime-conversion'

import {
  listRemoteCerudendFolderCatalog,
  type CerudendServerFolderCatalog
} from '../migration/linking/cerudend-server-folder-workspaces'

export function cerudendMigrationDestinationFor(
  environment: KnownRuntimeEnvironment
): CerudendMigrationDestinationCatalog {
  const pairingCode = encodePairingOffer(getPreferredPairingOffer(environment))
  const options = environment.runtimeId ? { expectedRuntimeId: environment.runtimeId } : {}
  return {
    readState: (manifest) =>
      readRemoteCerudendMigrationCatalogState(pairingCode, manifest, options),
    stage: (manifest) => stageRemoteCerudendMigrationCatalog(pairingCode, manifest, options),
    commit: (manifest) => commitRemoteCerudendMigrationCatalog(pairingCode, manifest, options),
    abort: (manifest) => abortRemoteCerudendMigrationCatalog(pairingCode, manifest, options),
    abortByReference: (manifest) =>
      abortRemoteCerudendMigrationCatalogByReference(pairingCode, manifest, options),
    stageChunk: (request) =>
      stageRemoteCerudendMigrationSnapshotChunk(pairingCode, request, options),
    readCapabilities: () => readRemoteCerudendMigrationCapabilities(pairingCode, options),
    stageBlobChunk: (request) =>
      stageRemoteCerudendMigrationBlobChunk(pairingCode, request, options)
  }
}

export function cerudendServerRepositoriesFor(
  environment: KnownRuntimeEnvironment
): Promise<CerudendServerRepository[]> {
  const pairingCode = encodePairingOffer(getPreferredPairingOffer(environment))
  return listRemoteCerudendRepositories(
    pairingCode,
    environment.runtimeId ? { expectedRuntimeId: environment.runtimeId } : {}
  )
}

export function cerudendServerFolderCatalogFor(
  environment: KnownRuntimeEnvironment
): Promise<CerudendServerFolderCatalog> {
  const pairingCode = encodePairingOffer(getPreferredPairingOffer(environment))
  return listRemoteCerudendFolderCatalog(
    pairingCode,
    environment.runtimeId ? { expectedRuntimeId: environment.runtimeId } : {}
  )
}

export function cerudendServerAutomationEnablerFor(
  environment: KnownRuntimeEnvironment
): EnableServerAutomation {
  const pairingCode = encodePairingOffer(getPreferredPairingOffer(environment))
  const options = environment.runtimeId ? { expectedRuntimeId: environment.runtimeId } : {}
  return (automation) => enableRemoteCerudendAutomation(pairingCode, automation, options)
}

export function conversionCollaborators(): Pick<
  CerudendManagedConversionArgs,
  | 'destinationFor'
  | 'serverRepositoriesFor'
  | 'serverFolderCatalogFor'
  | 'serverAutomationEnablerFor'
  | 'censusHost'
  | 'isBridgedPaneLease'
  | 'releaseDirectSession'
> {
  return {
    destinationFor: cerudendMigrationDestinationFor,
    serverRepositoriesFor: cerudendServerRepositoriesFor,
    serverFolderCatalogFor: cerudendServerFolderCatalogFor,
    serverAutomationEnablerFor: cerudendServerAutomationEnablerFor,
    censusHost: (target) => censusHostRelayTerminalsFor(target)(),
    isBridgedPaneLease: isBridgeableLease,
    releaseDirectSession: disconnectRegisteredSshTarget
  }
}
