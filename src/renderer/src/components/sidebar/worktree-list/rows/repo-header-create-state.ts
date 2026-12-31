import type { SshConnectionStatus } from '../../../../../../shared/remote-runtime/ssh/ssh-types'
import type { Repo } from '../../../../../../shared/repository/repo-types'
import { isGitRepoKind } from '../../../../../../shared/repository/repo-kind'
import { getSelectedRepoSshGate } from '../../../../lib/workspace/creation/new-workspace-ssh-gate'
import { translate } from '@/i18n/i18n'
import type { Translate } from '@/i18n/use-translate'

export type RepoHeaderCreateState = {
  disabled: boolean
  tooltip: string
  ariaLabel: string
  requiresSshReconnect: boolean
}

export function getRepoHeaderCreateState(
  input: {
    repo: Repo
    label: string
    /** From selectRepoSshGateInput, so a paired server's own target reads that server's state. */
    sshGate: { connectionId: string | null; status: SshConnectionStatus | null }
  },
  t: Translate = translate
): RepoHeaderCreateState {
  const label = t('sidebar.repoThread.newIn', 'New thread in {{value0}}', { value0: input.label })
  const ready = { disabled: false, tooltip: label, ariaLabel: label, requiresSshReconnect: false }
  if (!isGitRepoKind(input.repo)) {
    return ready
  }

  const sshGate = getSelectedRepoSshGate(input.sshGate)
  if (sshGate.selectedRepoRequiresConnection) {
    return {
      disabled: true,
      tooltip: t('sidebar.repoThread.reconnectFirst', 'Reconnect this host to start a thread'),
      ariaLabel: t(
        'sidebar.repoThread.reconnectFirstFor',
        'Reconnect this host to start a thread in {{value0}}',
        { value0: input.label }
      ),
      requiresSshReconnect: true
    }
  }

  return ready
}
