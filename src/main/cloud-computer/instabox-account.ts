import type { CloudComputerSize } from '../../shared/cloud-computer/cloud-computer'
import type { CloudComputerAccount, ProviderComputer } from './cloud-computer-account'
import { INSTALL_LABEL, INSTANCE_LABEL } from './cloud-computer-account'
import type { InstaboxApiClient, InstaboxMachine } from './instabox-api-client'

const STATES: Record<string, ProviderComputer['state'] | undefined> = {
  running: 'on',
  ready: 'on',
  starting: 'starting',
  creating: 'starting',
  stopping: 'stopping',
  resuming: 'starting',
  suspending: 'stopping',
  deleting: 'stopping',
  pausing: 'stopping',
  paused: 'asleep',
  suspended: 'asleep',
  stopped: 'asleep',
  failed: 'failed',
  error: 'failed'
}

function inferSize(vcpus: number | null | undefined): CloudComputerSize | null {
  if (!vcpus) {
    return null
  }
  if (vcpus <= 2) {
    return 'small'
  }
  if (vcpus <= 4) {
    return 'default'
  }
  if (vcpus <= 8) {
    return 'large'
  }
  return 'xlarge'
}

function toProviderComputer(machine: InstaboxMachine): ProviderComputer[] {
  const instanceId = machine.metadata?.[INSTANCE_LABEL]
  if (!instanceId) {
    return []
  }
  const parsedReady = Date.parse(machine.readyAt ?? machine.createdAt ?? '')
  return [
    {
      provider: 'instabox',
      id: machine.id,
      name: machine.name ?? null,
      instanceId,
      installId: machine.metadata?.[INSTALL_LABEL] ?? null,
      state: STATES[machine.state] ?? 'starting',
      size: inferSize(machine.spec?.vcpus),
      awakeSince: Number.isNaN(parsedReady) ? null : parsedReady,
      sleepsAt: null,
      filesKeptUntil: null,
      monthDollars: null
    }
  ]
}

export function instaboxAccount(client: InstaboxApiClient): CloudComputerAccount {
  return {
    list: async () =>
      (await client.list())
        .filter(({ state }) => state !== 'deleted')
        .flatMap((machine) => toProviderComputer(machine)),
    sleep: (id) => client.suspend(id),
    remove: async (id) => {
      await client.remove(id)
    }
  }
}
