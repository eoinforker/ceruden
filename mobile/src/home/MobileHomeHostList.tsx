import { memo, useCallback } from 'react'
import { useMobileTranslation } from '../i18n/use-mobile-translation'
import type { ConnectionState } from '../transport/connection/connection-state'
import type { HostCatalogEntry } from '../host-catalog/host-profile'
import type { HostWorktreeInfo } from '../worktree/catalog/home-worktree-info'
import {
  classifyHomeHostConnection,
  type HomeHostConnections
} from './home-host-connection-projection'
import { ComputerGrid, ComputerTilePlaceholder } from './computers/ComputerGrid'
import { ComputerTile, PairComputerTile } from './computers/ComputerTile'
import { MobileHomeSectionHeading } from './MobileHomeSectionHeading'

type MobileHomeHostListProps = {
  autoConnectHostIds: string[]
  first: boolean
  hostAttempts: Record<string, number>
  hostLastConnected: Record<string, number | null>
  hostConnections: HomeHostConnections
  hosts: HostCatalogEntry[]
  hostStates: Record<string, ConnectionState>
  /** Agents waiting on the user, per desktop. */
  needsYouByHost: Readonly<Record<string, number>>
  worktreeInfo: Record<string, HostWorktreeInfo>
  onOpen: (host: HostCatalogEntry) => void
  onOpenActions: (host: HostCatalogEntry) => void
  onPairDesktop: () => void
  /** Stands in for the computers' tiles until the paired list is read; "Pair a computer" stays real. */
  placeholders: number
  /** Until then they hold their room unseen. */
  placeholdersRevealed: boolean
}

/** Home's Computers section: one tile per paired computer, then "Pair a computer". */
export function MobileHomeHostList(props: MobileHomeHostListProps) {
  const t = useMobileTranslation()
  return (
    <>
      <MobileHomeSectionHeading
        title={t('home.listHeader.computersHeading', 'Computers')}
        first={props.first}
      />
      <ComputerGrid
        after={(ownRow) => <PairComputerTile wide={ownRow} onPress={props.onPairDesktop} />}
      >
        {Array.from({ length: props.placeholders }, (_, at) => (
          <ComputerTilePlaceholder key={at} revealed={props.placeholdersRevealed} />
        ))}
        {props.hosts.map((host) => (
          <MobileHomeHostTile
            key={host.id}
            item={host}
            autoConnectHostIds={props.autoConnectHostIds}
            hostAttempts={props.hostAttempts}
            hostLastConnected={props.hostLastConnected}
            hostConnections={props.hostConnections}
            hostStates={props.hostStates}
            needsYou={props.needsYouByHost[host.id] ?? 0}
            worktreeInfo={props.worktreeInfo}
            onOpen={props.onOpen}
            onOpenActions={props.onOpenActions}
          />
        ))}
      </ComputerGrid>
    </>
  )
}

type MobileHomeHostTileProps = Pick<
  MobileHomeHostListProps,
  | 'autoConnectHostIds'
  | 'hostAttempts'
  | 'hostLastConnected'
  | 'hostConnections'
  | 'hostStates'
  | 'worktreeInfo'
  | 'onOpen'
  | 'onOpenActions'
> & { item: HostCatalogEntry; needsYou: number }

const MobileHomeHostTile = memo(function MobileHomeHostTile(props: MobileHomeHostTileProps) {
  const { item, onOpen, onOpenActions } = props
  const t = useMobileTranslation()
  const { state, verdict } = classifyHomeHostConnection(item, props, t)
  const connection = props.hostConnections[item.id]
  const open = useCallback(() => onOpen(item), [item, onOpen])
  const openActions = useCallback(() => onOpenActions(item), [item, onOpenActions])

  return (
    <ComputerTile
      host={item}
      credentialStatus={item.credentialStatus}
      state={state}
      verdict={verdict}
      path={connection?.path ?? 'lan'}
      worktreeInfo={props.worktreeInfo[item.id]}
      needsYou={props.needsYou}
      onPress={open}
      onOpenActions={openActions}
    />
  )
})
