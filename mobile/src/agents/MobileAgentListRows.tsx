import { Fragment, useCallback, useMemo, useState } from 'react'
import { View } from 'react-native'
import { AGENT_ROW_TEXT_INSET } from './AgentRowPicture'
import { homeListStylesSheet } from '../home/home-list-styles'
import {
  useMobileThreadTriage,
  type ThreadTriageState,
  type UseMobileThreadTriageOptions
} from '../home/triage'
import type { HostProfile } from '../host-catalog/host-profile'
import { useThemedStyles } from '../theme/themed-styles'
import {
  isDisclosureOpen,
  toggleDisclosure
} from '../worktree/agent-lineage/agent-child-disclosure'
import type { AgentListSection } from './agent-list-model'
import type { AgentListRow } from './agent-list-rows'
import {
  agentRowSwipeActions,
  clearSwipeAction,
  MobileAgentListRow,
  WORKER_INDENT,
  workersKey,
  type AgentListRowHandlers
} from './MobileAgentListRow'
import {
  collectTriageHostObservations,
  partitionTriagedAgentRows
} from './mobile-agent-triage-partition'
import { MobileAgentTriageFooter } from './MobileAgentTriageShelf'

export {
  agentRowSwipeActions,
  clearSwipeAction,
  MobileAgentListRow,
  WORKER_INDENT,
  type AgentListRowHandlers
}

type ShownRow = { row: AgentListRow; key: string; workersOpen?: boolean; top?: boolean }

/** One inset group of agent rows, with each coordinator's workers: Feed's Active strip. */
export function MobileAgentListRows(props: {
  handlers: AgentListRowHandlers
  rows: readonly AgentListRow[]
  footer: AgentListSection['footer']
  nameDesktop: boolean
  hosts: readonly HostProfile[]
  /** Stored rows draw no state, so their dots fade in when the live read lands (Feed's Active). */
  staleStateEmpty?: boolean
  /** Each top-level row's drawn height, by row key; workers shown under it are not included. */
  onRowLayout?: (key: string, height: number) => void
  /** Optional overrides for thread triage persistence and clock (used by tests/host-scoped callers). */
  triageOptions?: Omit<UseMobileThreadTriageOptions, 'hosts'>
}) {
  const { onRowLayout } = props
  const homeListStyles = useThemedStyles(homeListStylesSheet)
  // Disclosures live in a module cache so they survive remounts; this only redraws after a toggle.
  const [, setRevision] = useState(0)
  const [snoozedOpen, setSnoozedOpen] = useState(false)
  const [settledOpen, setSettledOpen] = useState(false)
  const toggle = useCallback((key: string) => {
    toggleDisclosure(key)
    setRevision((revision) => revision + 1)
  }, [])
  const hostObservations = useMemo(() => collectTriageHostObservations(props.rows), [props.rows])
  const triage = useMobileThreadTriage({ ...props.triageOptions, hosts: hostObservations })
  const { settle, unsnooze, restore } = triage
  const onTriageAction = useCallback(
    (row: AgentListRow, mode: ThreadTriageState) => {
      if (mode === 'active') {
        settle(row.key, row.title)
      } else if (mode === 'snoozed') {
        unsnooze(row.key)
      } else {
        restore(row.key)
      }
    },
    [restore, settle, unsnooze]
  )
  const partitioned = useMemo(
    () => partitionTriagedAgentRows(props.rows, props.hosts, triage),
    [props.hosts, props.rows, triage]
  )
  const hostById = new Map(props.hosts.map((host) => [host.id, host]))
  const withWorkers = (rows: readonly AgentListRow[], prefix: string) =>
    rows.flatMap((row): ShownRow[] => {
      const key = `${prefix}${row.key}`
      const workersOpen = row.workers.length > 0 ? isDisclosureOpen(workersKey(row)) : undefined
      const workers = workersOpen
        ? row.workers.map((worker) => ({ row: worker, key: `${key}>${worker.key}` }))
        : []
      return [{ row, key, workersOpen, top: true }, ...workers]
    })
  const renderRows = (
    items: readonly ShownRow[],
    separateFirst: boolean,
    mode: ThreadTriageState
  ) =>
    items.map((item, index) => (
      <Fragment key={item.key}>
        {index > 0 || separateFirst ? (
          <View
            style={[
              homeListStyles.separator,
              { marginLeft: AGENT_ROW_TEXT_INSET + item.row.depth * WORKER_INDENT }
            ]}
          />
        ) : null}
        <View
          onLayout={
            onRowLayout && item.top
              ? (event) => onRowLayout(item.row.key, event.nativeEvent.layout.height)
              : undefined
          }
        >
          <MobileAgentListRow
            row={item.row}
            host={hostById.get(item.row.hostId) ?? null}
            footer={props.footer}
            nameDesktop={props.nameDesktop}
            workersOpen={item.workersOpen}
            onToggleWorkers={toggle}
            handlers={props.handlers}
            staleStateEmpty={props.staleStateEmpty}
            triageMode={item.top ? mode : undefined}
            onTriageAction={item.top ? onTriageAction : undefined}
          />
        </View>
      </Fragment>
    ))
  return (
    <View style={homeListStyles.group}>
      {renderRows(withWorkers(partitioned.active, ''), false, 'active')}
      <MobileAgentTriageFooter
        hasActive={partitioned.active.length > 0}
        snoozedCount={partitioned.snoozed.length}
        settledCount={partitioned.settled.length}
        snoozedOpen={snoozedOpen}
        settledOpen={settledOpen}
        onToggleSnoozed={() => setSnoozedOpen((open) => !open)}
        onToggleSettled={() => setSettledOpen((open) => !open)}
        renderSnoozed={() =>
          renderRows(withWorkers(partitioned.snoozed, 'snoozed:'), true, 'snoozed')
        }
        renderSettled={() =>
          renderRows(withWorkers(partitioned.settled, 'settled:'), true, 'settled')
        }
        undoBanner={triage.undoBanner}
        onUndo={triage.undo}
        quietHostNames={partitioned.quietHostNames}
      />
    </View>
  )
}
