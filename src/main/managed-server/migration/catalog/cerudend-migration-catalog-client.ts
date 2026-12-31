import { hasModernAutomationLaunchSetup } from '../../../../shared/automations/launch/automation-launch-setup'
import { automationCanonicalLaunchSetup } from '../../../../shared/automations/launch/automation-canonical-launch-setup'
import { AUTOMATION_LAUNCH_SETUP_RUNTIME_CAPABILITY } from '../../../../shared/automations/automation-runtime-capabilities'
import {
  parseCerudendMigrationCatalogAbortResult,
  parseCerudendMigrationCatalogState
} from '../../../../shared/cerudend-migration/cerudend-migration-catalog-state'

import type {
  CerudendMigrationCatalogAbortResult,
  CerudendMigrationCatalogState,
  CerudendMigrationManifest
} from '../../../../shared/cerudend-migration/cerudend-migration-manifest'

import {
  findUnsupportedMigrationBlobKind,
  cerudendMigrationBlobKindUnsupportedBlocker
} from '../../../../shared/cerudend-migration/cerudend-migration-blob-transfer'

import type { CerudendMigrationBlobDescriptor } from '../../../../shared/cerudend-migration/cerudend-migration-blob-transfer'
import { cerudendMigrationManifestBlobs } from '../../../../shared/cerudend-migration/cerudend-migration-automation-run-history'
import { parsePairingCode } from '../../../../shared/remote-runtime/pairing/pairing'
import { assertCerudendMigrationRequestFits } from './cerudend-migration-request-budget'
import { hasExtraAgentArgs } from '../../../../shared/agent-launch/startup/automation-extra-agent-args'
import { requiredCerudendMigrationSourceCapability } from '../../../../shared/cerudend-migration/cerudend-migration-source-kind'
import type { CatalogRequestOptions } from './cerudend-migration-request'
import { sendSupportedMigrationRequest } from './cerudend-migration-request'

type CerudendCatalogMigrationOperation = 'abort' | 'commit' | 'stage' | 'state'

const METHOD_BY_OPERATION: Record<CerudendCatalogMigrationOperation, string> = {
  abort: 'cerudend.migration.abortCatalog',
  commit: 'cerudend.migration.commitCatalog',
  stage: 'cerudend.migration.stageCatalog',
  state: 'cerudend.migration.catalogState'
}

export function stageRemoteCerudendMigrationCatalog(
  pairingCode: string,
  manifest: CerudendMigrationManifest,
  options: CatalogRequestOptions = {}
): Promise<CerudendMigrationCatalogState> {
  return requestCatalogState(pairingCode, 'stage', manifest, options)
}

/** Expected blobs make the destination refuse incomplete commits. */
export async function commitRemoteCerudendMigrationCatalog(
  pairingCode: string,
  manifest: CerudendMigrationManifest,
  options: CatalogRequestOptions & {
    expectedBlobs?: readonly CerudendMigrationBlobDescriptor[]
  } = {}
): Promise<CerudendMigrationCatalogState> {
  const result = await request(pairingCode, 'commit', manifest, options, options.expectedBlobs)
  return parseCerudendMigrationCatalogState(result, manifest)
}

export function readRemoteCerudendMigrationCatalogState(
  pairingCode: string,
  manifest: CerudendMigrationManifest,
  options: CatalogRequestOptions = {}
): Promise<CerudendMigrationCatalogState> {
  return requestCatalogState(pairingCode, 'state', manifest, options)
}

export async function abortRemoteCerudendMigrationCatalog(
  pairingCode: string,
  manifest: CerudendMigrationManifest,
  options: CatalogRequestOptions = {}
): Promise<CerudendMigrationCatalogAbortResult> {
  const result = await request(pairingCode, 'abort', manifest, options)
  const parsed = parseCerudendMigrationCatalogAbortResult(result, manifest)
  // Older already-absent replies prove no durability, unlike real aborts.
  if (parsed.state === 'absent' && !parsed.aborted && parsed.durableAbsent !== true) {
    throw new Error('cerudend_migration_abort_durability_unverifiable:destination_update_required')
  }
  return parsed
}

async function requestCatalogState(
  pairingCode: string,
  operation: Exclude<CerudendCatalogMigrationOperation, 'abort'>,
  manifest: CerudendMigrationManifest,
  options: CatalogRequestOptions
): Promise<CerudendMigrationCatalogState> {
  const result = await request(pairingCode, operation, manifest, options)
  return parseCerudendMigrationCatalogState(result, manifest)
}

async function request(
  pairingCode: string,
  operation: CerudendCatalogMigrationOperation,
  manifest: CerudendMigrationManifest,
  options: CatalogRequestOptions,
  expectedBlobs: readonly CerudendMigrationBlobDescriptor[] = []
): Promise<unknown> {
  const pairing = parsePairingCode(pairingCode)
  if (!pairing) {
    throw new Error('cerudend_migration_pairing_code_invalid')
  }
  // Preserve exact { manifest } wire shape for blob-free and SSH moves.
  const params = expectedBlobs.length > 0 ? { manifest, expectedBlobs } : { manifest }
  // Validation-size limits can exceed sealed-frame capacity; reject before the host closes the socket.
  assertCerudendMigrationRequestFits(params)
  const imports = operation === 'stage' || operation === 'commit'
  const carriesExtraAgentArgs =
    imports &&
    (manifest.payload.dormantState?.automations ?? []).some((automation) =>
      hasExtraAgentArgs(automation.extraAgentArgs)
    )
  // An older host would drop the blob a manifest names and import without its rows.
  const requiredBlobs = imports
    ? [...expectedBlobs, ...cerudendMigrationManifestBlobs(manifest)]
    : expectedBlobs
  const response = await sendSupportedMigrationRequest(
    pairing,
    METHOD_BY_OPERATION[operation],
    params,
    options,
    carriesExtraAgentArgs,
    // Recheck source capabilities on every operation; older hosts may misparse non-SSH sources.
    requiredCerudendMigrationSourceCapability(manifest.source),
    // Hosts without blob capability would strip expectedBlobs and commit unchecked.
    (capabilities) => {
      if (
        imports &&
        (manifest.payload.dormantState?.automations ?? []).some((automation) =>
          hasModernAutomationLaunchSetup(automationCanonicalLaunchSetup(automation))
        ) &&
        !capabilities.includes(AUTOMATION_LAUNCH_SETUP_RUNTIME_CAPABILITY)
      ) {
        throw new Error(
          'Update Ceruden on the destination host to keep automation agent launch settings.'
        )
      }
      const unsupported = findUnsupportedMigrationBlobKind(requiredBlobs, capabilities)
      if (unsupported) {
        throw new Error(cerudendMigrationBlobKindUnsupportedBlocker(unsupported))
      }
    }
  )
  if (!response.ok) {
    throw new Error(`cerudend_migration_${operation}_failed:${response.error.message}`)
  }
  return response.result
}
