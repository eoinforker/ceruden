// Joins what the provider is running with what this install knows, so no paid computer goes unseen.
import {
  DEFAULT_CLOUD_COMPUTER_PROVIDER,
  isCloudComputerProvider,
  isCloudComputerRecipe,
  type CloudComputer,
  type CloudComputerProvider,
  type CloudComputerState
} from '../../shared/cloud-computer/cloud-computer'
import type { EphemeralVmRuntimeRecord } from '../../shared/remote-runtime/ephemeral-vm-store/ephemeral-vm-runtimes'
import { readUserData } from './boat-recipe-values'
import type { ProviderComputer } from './cloud-computer-account'

/** `found` is null when the provider couldn't be asked. */
export function joinCloudComputers(
  found: readonly ProviderComputer[] | null,
  runtimes: readonly EphemeralVmRuntimeRecord[],
  installId: string | null
): CloudComputer[] {
  const records = runtimes.filter(
    (runtime) => isCloudComputerRecipe({ id: runtime.recipeId }) && runtime.status !== 'cleaned'
  )
  const matched = new Set<string>()
  const known = records.map((record) => {
    const machineId = readUserData(record.recipeResult, 'sandboxId')
    const rawProvider = readUserData(record.recipeResult, 'provider')
    const recordProvider: CloudComputerProvider = isCloudComputerProvider(rawProvider)
      ? rawProvider
      : DEFAULT_CLOUD_COMPUTER_PROVIDER
    const computer = found?.find(
      ({ id, instanceId, provider }) =>
        (provider ?? DEFAULT_CLOUD_COMPUTER_PROVIDER) === recordProvider &&
        (id === machineId || instanceId === record.id)
    )
    if (computer) {
      matched.add(`${computer.provider ?? DEFAULT_CLOUD_COMPUTER_PROVIDER}:${computer.id}`)
    }
    return fromRecord(record, computer, machineId, recordProvider, found !== null)
  })
  const unknown = (found ?? [])
    .filter(
      ({ id, provider }) => !matched.has(`${provider ?? DEFAULT_CLOUD_COMPUTER_PROVIDER}:${id}`)
    )
    .map((computer): CloudComputer => ({
      ...providerFields(computer),
      runtimeId: null,
      workspaceId: null,
      fromElsewhere: computer.installId !== installId,
      failure: null
    }))
  return [...unknown, ...known].sort((a, b) => urgency(a) - urgency(b))
}

function fromRecord(
  record: EphemeralVmRuntimeRecord,
  computer: ProviderComputer | undefined,
  machineId: string | null,
  provider: CloudComputerProvider,
  asked: boolean
): CloudComputer {
  const base: Omit<CloudComputer, 'state'> = computer
    ? providerFields(computer)
    : {
        provider,
        machineId,
        name: null,
        size: null,
        awakeSince: null,
        sleepsAt: null,
        filesKeptUntil: null,
        monthDollars: null,
        previewUrl: null,
        runtimeId: null,
        workspaceId: null,
        fromElsewhere: false,
        failure: null
      }
  return {
    ...base,
    provider: computer?.provider ?? provider,
    runtimeId: record.id,
    workspaceId: record.workspaceId ?? null,
    name: record.workspaceName ?? base.name,
    state: recordState(record, computer, asked),
    failure: record.cleanupLastError
      ? {
          error: record.cleanupLastError,
          ...(record.cleanupLastErrorCode ? { errorCode: record.cleanupLastErrorCode } : {}),
          ...(record.cleanupLastErrorParams ? { errorParams: record.cleanupLastErrorParams } : {})
        }
      : null
  }
}

function recordState(
  record: EphemeralVmRuntimeRecord,
  computer: ProviderComputer | undefined,
  asked: boolean
): CloudComputerState {
  if (record.status === 'cleanup_pending') {
    return 'deleting'
  }
  if (record.status === 'provisioning') {
    return 'starting'
  }
  return computer?.state ?? (asked ? 'gone' : 'unknown')
}

function providerFields(computer: ProviderComputer): CloudComputer {
  const { id, name, state, size, awakeSince, sleepsAt, filesKeptUntil, monthDollars, previewUrl } =
    computer
  return {
    provider: computer.provider ?? DEFAULT_CLOUD_COMPUTER_PROVIDER,
    machineId: id,
    runtimeId: null,
    workspaceId: null,
    name,
    state,
    size,
    awakeSince,
    sleepsAt,
    filesKeptUntil,
    monthDollars,
    previewUrl: previewUrl ?? null,
    fromElsewhere: false,
    failure: null
  }
}

/** Costing money unwatched first, then on, then the rest. */
function urgency(computer: CloudComputer): number {
  const costs = computer.state !== 'asleep' && computer.state !== 'gone'
  if (computer.failure || (computer.runtimeId === null && costs)) {
    return 0
  }
  return costs ? 1 : 2
}
