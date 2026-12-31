import {
  CLOUD_COMPUTER_SIZES,
  type CloudComputerProvider
} from '../../shared/cloud-computer/cloud-computer'
import type { BoatApiClient, BoatSandbox } from './boat-api-client'
import { deleteSandbox } from './boat-sandbox-calls'
import {
  INSTALL_LABEL,
  INSTANCE_LABEL,
  type CloudComputerAccount,
  type ProviderComputer
} from './cloud-computer-account'

const STATES: Record<string, ProviderComputer['state'] | undefined> = {
  ready: 'on',
  idle: 'on',
  running: 'on',
  archiving: 'stopping',
  archived: 'asleep',
  error: 'failed'
}

export function boatAccount(
  client: BoatApiClient,
  provider: CloudComputerProvider = 'boat'
): CloudComputerAccount {
  return {
    list: async () =>
      (await client.list()).flatMap((sandbox) => toProviderComputer(sandbox, provider)),
    sleep: (id) => client.stop(id),
    remove: async (id) => {
      await deleteSandbox(client, id)
    }
  }
}

function toProviderComputer(
  sandbox: BoatSandbox,
  provider: CloudComputerProvider
): ProviderComputer[] {
  const instanceId = sandbox.labels?.[INSTANCE_LABEL]
  // `cancelled` never got a machine, and expired data leaves nothing to keep or pay for.
  if (!instanceId || sandbox.state === 'cancelled' || sandbox.dataExpiredAt) {
    return []
  }
  return [
    {
      provider,
      id: sandbox.id,
      name: sandbox.name ?? null,
      instanceId,
      installId: sandbox.labels?.[INSTALL_LABEL] ?? null,
      state: STATES[sandbox.state] ?? 'starting',
      size: CLOUD_COMPUTER_SIZES.find((size) => size === sandbox.type) ?? null,
      awakeSince: time(sandbox.awakeSince),
      sleepsAt: time(sandbox.archiveAfter),
      filesKeptUntil: time(sandbox.dataExpiresAt),
      monthDollars: sandbox.cost?.dollars ?? null
    }
  ]
}

function time(value: string | null | undefined): number | null {
  const parsed = Date.parse(value ?? '')
  return Number.isNaN(parsed) ? null : parsed
}
