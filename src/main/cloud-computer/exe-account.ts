import type { CloudComputerSize } from '../../shared/cloud-computer/cloud-computer'
import type { CloudComputerAccount, ProviderComputer } from './cloud-computer-account'
import { INSTALL_LABEL, INSTANCE_LABEL } from './cloud-computer-account'
import type { ExeApiClient, ExeVm } from './exe-api-client'

const STATES: Record<string, ProviderComputer['state'] | undefined> = {
  running: 'on',
  ready: 'on',
  starting: 'starting',
  creating: 'starting',
  pausing: 'stopping',
  stopping: 'stopping',
  paused: 'asleep',
  stopped: 'asleep',
  error: 'failed',
  failed: 'failed'
}

function tagValue(tags: readonly string[], key: string): string | null {
  const prefix = `${key}:`
  const match = tags.find((tag) => tag.startsWith(prefix))
  return match ? match.slice(prefix.length) : null
}

function inferSize(vcpus: number | null): CloudComputerSize | null {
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

function toProviderComputer(vm: ExeVm): ProviderComputer[] {
  const instanceId = tagValue(vm.tags, INSTANCE_LABEL)
  if (!instanceId) {
    return []
  }
  const created = Date.parse(vm.createdAt ?? '')
  return [
    {
      provider: 'exe',
      id: vm.name,
      name: vm.name,
      instanceId,
      installId: tagValue(vm.tags, INSTALL_LABEL),
      state: STATES[vm.status.toLowerCase()] ?? 'on',
      size: inferSize(vm.vcpus),
      awakeSince: Number.isNaN(created) ? null : created,
      sleepsAt: null,
      filesKeptUntil: null,
      monthDollars: null
    }
  ]
}

export function exeAccount(client: ExeApiClient): CloudComputerAccount {
  return {
    list: async () => (await client.list()).flatMap((vm) => toProviderComputer(vm)),
    sleep: (name) => client.pause(name),
    remove: async (name) => {
      await client.remove(name)
    }
  }
}
