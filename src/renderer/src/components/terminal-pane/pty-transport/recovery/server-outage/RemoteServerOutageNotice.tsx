import { useAppStore } from '@/store/index'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { resumeEphemeralVmWorkspace } from '@/lib/workspace/activation/sidebar-worktree-activation'
import type { CalmStatusView } from '@/runtime/hosts/connections/use-calm-status-reveal'
import { RemoteRuntimeRecoveryCard } from '../../remote-runtime/recovery/RemoteRuntimeRecoveryCard'
import { remoteRuntimeRecoveryCopy } from '../../remote-runtime/recovery/remote-runtime-recovery-copy'
import {
  selectRemoteServerOutageCause,
  selectRuntimeServerName,
  selectRuntimeServerTailscaleHost
} from './remote-server-outage'
import { useTranslate } from '@/i18n/use-translate'

/** Show one shared server-outage notice; its reveal state keeps pane recovery banners quiet. */
export function RemoteServerOutageNotice({
  environmentId,
  reveal
}: {
  environmentId: string
  reveal: CalmStatusView
}): React.JSX.Element | null {
  const t = useTranslate()
  const serverName = useAppStore((state) => selectRuntimeServerName(state, environmentId))
  const cause = useAppStore((state) => selectRemoteServerOutageCause(state, environmentId))
  const tailscaleHost = useAppStore((state) =>
    selectRuntimeServerTailscaleHost(state, environmentId)
  )
  const asleep = useAppStoreKey('ephemeralVmRuntimesByWorkspaceId', (byWorkspaceId) => {
    const vm = Object.values(byWorkspaceId).find(
      (entry) => entry.runtimeEnvironmentId === environmentId
    )
    return vm?.status === 'suspended' ? vm.workspaceId : null
  })
  const waking = useAppStoreKey('wakingEphemeralVmWorkspaceIds', (wakingIds) =>
    asleep ? Boolean(wakingIds[asleep]) : false
  )
  if (!reveal.visible) {
    return null
  }
  if (asleep) {
    return (
      <RemoteRuntimeRecoveryCard
        icon={waking ? 'retrying' : 'waiting'}
        data={{ 'data-remote-server-outage-notice': environmentId }}
        title={
          waking
            ? t('ephemeralVm.asleep.wakingTitle', 'Waking the computer')
            : t('ephemeralVm.asleep.title', 'This computer is asleep')
        }
        body={t(
          'ephemeralVm.asleep.body',
          'Its files are kept. Anything that was running stopped when it went to sleep.'
        )}
        action={
          waking
            ? null
            : {
                label: t('ephemeralVm.asleep.wake', 'Wake it'),
                onClick: () => void resumeEphemeralVmWorkspace(asleep)
              }
        }
      />
    )
  }
  const copy = remoteRuntimeRecoveryCopy(cause, serverName, t)
  return (
    <RemoteRuntimeRecoveryCard
      icon="retrying"
      data={{
        'data-remote-server-outage-notice': environmentId,
        'data-terminal-remote-runtime-recovery-cause': cause
      }}
      title={copy.title}
      body={copy.body}
      downSince={reveal.downSince}
      tailscaleHost={cause === 'connection-lost' ? tailscaleHost : null}
    />
  )
}
