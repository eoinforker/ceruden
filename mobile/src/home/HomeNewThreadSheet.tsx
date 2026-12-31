import { useMemo } from 'react'
import { NewThreadSheet } from '../new-thread/NewThreadSheet'
import { newThreadPlaces } from '../new-thread/new-thread-places'
import { useOpenMobileSession } from '../session/use-open-mobile-session'
import { LOCAL_EXECUTION_HOST_ID } from '../../../src/shared/execution-host/execution-host'
import { listedWorkspaces } from '../worktree/catalog/home-worktree-info'
import { homeSideChatBots, useStartHomeBotSideChat } from './bots/use-start-home-bot-side-chat'
import type { MobileHomeData } from './use-mobile-home-data'
import { homeComputerTitle } from './workspaces/use-home-workspace-sections'

/** Home's +, over every connected computer. */
export function HomeNewThreadSheet(props: {
  data: MobileHomeData
  visible: boolean
  active: boolean
  onClose: () => void
  onNewWorkspace?: () => void
  onNewBot?: () => void
}) {
  const { data, visible } = props
  const { bots, hostStates, sortedHosts, worktreeInfo } = data
  const openMobileSession = useOpenMobileSession()
  const startSideChat = useStartHomeBotSideChat(props.active)
  const places = useMemo(
    () =>
      visible
        ? newThreadPlaces(
            sortedHosts.flatMap(({ id }) => {
              const info = hostStates[id] === 'connected' ? worktreeInfo[id] : undefined
              return info ? [{ hostId: id, rows: listedWorkspaces(info) }] : []
            })
          )
        : [],
    [hostStates, sortedHosts, visible, worktreeInfo]
  )
  const sideChatBots = useMemo(() => (visible ? homeSideChatBots(bots.rows) : []), [bots, visible])
  return (
    <NewThreadSheet
      visible={visible}
      onClose={props.onClose}
      places={places}
      clients={data.allClients}
      computerName={(hostId) => {
        const host = sortedHosts.find((entry) => entry.id === hostId)
        return host && homeComputerTitle(host)
      }}
      onOpenThread={(place, paneKey) =>
        openMobileSession({
          hostId: place.hostId,
          worktreeId: place.worktreeId,
          name: place.workspace,
          ...(place.exec === LOCAL_EXECUTION_HOST_ID ? {} : { executionHost: place.exec }),
          // Home spans computers, so Back returns here rather than to one computer's list.
          standalone: true,
          ...(paneKey ? { paneKey } : {})
        })
      }
      onNewWorkspace={props.onNewWorkspace}
      onNewBot={props.onNewBot}
      bots={sideChatBots}
      onStartSideChat={startSideChat}
    />
  )
}
