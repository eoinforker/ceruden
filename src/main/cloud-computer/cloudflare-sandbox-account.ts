import { CLOUD_COMPUTER_SIZES } from '../../shared/cloud-computer/cloud-computer'
import type { CloudComputerAccount, ProviderComputer } from './cloud-computer-account'
import { INSTALL_LABEL, INSTANCE_LABEL } from './cloud-computer-account'
import type {
  CloudflareSandboxApiClient,
  CloudflareSandboxRecord
} from './cloudflare-sandbox-api-client'

const STATES: Record<string, ProviderComputer['state'] | undefined> = {
  on: 'on',
  running: 'on',
  starting: 'starting',
  stopping: 'stopping',
  asleep: 'asleep',
  sleeping: 'asleep',
  stopped: 'asleep',
  failed: 'failed',
  error: 'failed'
}

function toProviderComputer(sandbox: CloudflareSandboxRecord): ProviderComputer[] {
  const instanceId = sandbox.labels?.[INSTANCE_LABEL]
  if (!instanceId) {
    return []
  }
  return [
    {
      provider: 'cloudflare',
      id: sandbox.id,
      name: sandbox.name ?? null,
      instanceId,
      installId: sandbox.labels?.[INSTALL_LABEL] ?? null,
      state: STATES[sandbox.state] ?? 'on',
      size: CLOUD_COMPUTER_SIZES.find((s) => s === sandbox.size) ?? null,
      awakeSince: sandbox.awakeSince ?? null,
      sleepsAt: sandbox.sleepsAt ?? null,
      filesKeptUntil: null,
      monthDollars: sandbox.monthDollars ?? null,
      previewUrl: sandbox.previewUrl ?? null
    }
  ]
}

export function cloudflareSandboxAccount(client: CloudflareSandboxApiClient): CloudComputerAccount {
  return {
    list: async () => (await client.list()).flatMap((sandbox) => toProviderComputer(sandbox)),
    sleep: (id) => client.sleep(id),
    remove: async (id) => {
      await client.remove(id)
    }
  }
}
