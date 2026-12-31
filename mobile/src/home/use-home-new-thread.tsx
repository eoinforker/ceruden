import { useCallback, useState, type ReactElement } from 'react'
import { newWorkspaceOverlayHref } from '../new-workspace/new-workspace-overlay-route'
import { HomeNewThreadSheet } from './HomeNewThreadSheet'
import type { MobileHomeData } from './use-mobile-home-data'

/** Home's + and its sheet; the openers are absent while no computer is connected to start on. */
export function useHomeNewThread(
  data: MobileHomeData,
  active: boolean,
  onNewBot: (() => void) | undefined
): { onNewThread?: () => void; onNewWorkspace?: () => void; sheet: ReactElement } {
  const { connectedHosts, router } = data
  const [open, setOpen] = useState(false)
  const onNewThread = useCallback(() => setOpen(true), [])
  const onNewWorkspace = useCallback(
    () => router.push(newWorkspaceOverlayHref(connectedHosts.map((host) => host.id))),
    [router, connectedHosts]
  )
  const canStart = connectedHosts.length > 0
  return {
    ...(canStart ? { onNewThread, onNewWorkspace } : {}),
    sheet: (
      <HomeNewThreadSheet
        data={data}
        visible={open && canStart}
        active={active}
        onClose={() => setOpen(false)}
        onNewWorkspace={onNewWorkspace}
        onNewBot={onNewBot}
      />
    )
  }
}
