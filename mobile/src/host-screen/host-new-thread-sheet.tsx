import { useMemo } from 'react'
import { useHostProfile } from '../host-catalog/use-host-profile'
import { useHostDisplay } from '../host-descriptors/use-host-display'
import { NewThreadSheet } from '../new-thread/NewThreadSheet'
import { newThreadPlaces } from '../new-thread/new-thread-places'
import type { HostScreenController } from './use-host-screen-controller'

/** One computer's +. */
export function HostNewThreadSheet({
  controller,
  visible,
  onClose
}: {
  controller: HostScreenController
  visible: boolean
  onClose: () => void
}) {
  const { actions, client, hidden, hostId, state } = controller
  const { worktrees } = state
  const shown = visible && !hidden
  const name = useHostDisplay(useHostProfile(hostId)).title
  const places = useMemo(
    () => (shown ? newThreadPlaces([{ hostId, rows: worktrees }]) : []),
    [hostId, shown, worktrees]
  )
  const clients = useMemo(() => (client ? [{ hostId, client }] : []), [client, hostId])
  return (
    <NewThreadSheet
      visible={shown}
      onClose={onClose}
      places={places}
      clients={clients}
      computerName={() => name}
      onOpenThread={(place, paneKey) => {
        actions.openWorktreeSession(
          {
            worktreeId: place.worktreeId,
            hostId: place.owner,
            displayName: place.workspace,
            repo: place.project
          },
          paneKey ?? undefined
        )
      }}
      onNewWorkspace={actions.openNewWorktreeModal}
    />
  )
}
