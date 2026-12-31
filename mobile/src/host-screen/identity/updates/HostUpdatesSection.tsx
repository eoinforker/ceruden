import { useCallback, useEffect, useRef, useState } from 'react'
import { View } from 'react-native'
import { useFocusEffect } from 'expo-router'
import {
  AGENT_CLI_UPDATE_AGENTS,
  AGENT_CLI_UPDATE_MOBILE_RUNTIME_CAPABILITY,
  type AgentCliUpdateAgent
} from '../../../../../src/shared/agent-launch/installation/agent-cli-update'
import {
  agentCliUpdateBusy,
  agentCliUpdateHostRows,
  agentCliUpdateStartable,
  type AgentCliUpdateHostRow
} from '../../../../../src/shared/agent-launch/installation/agent-cli-update-runs'
import { REMOTE_SERVER_UPDATE_MOBILE_CAPABILITY } from '../../../../../src/shared/remote-runtime/host-catalog/remote-server-update'
import { canUpdateCerudenFromPhone } from '../../../host-descriptors/host-ceruden-update-support'
import { hasReachedAppVersion } from '../../../../../src/shared/app-lifecycle/identity/app-version'
import { useRpcClientContext } from '../../../transport/connection/client-context'
import { useHostProtocolGates } from '../../../components/host-connection/host-protocol-gates-context'
import { LIST_LEADING_INSET, ListRow } from '../../../components/list/ListGroup'
import { CerudenLogo } from '../../../components/icons/CerudenLogo'
import { MobileBotTextButton } from '../../../bots/MobileBotTextButton'
import { hostManualUpdateSteps } from '../../../host-descriptors/host-manual-update-steps'
import { useMobileTranslation } from '../../../i18n/use-mobile-translation'
import { useClipboardWriter } from '../../../platform/clipboard/clipboard'
import { SettingsNote, SettingsSection } from '../../../settings/settings-screen-frame'
import { useMobileColors } from '../../../theme/use-mobile-color-scheme'
import type { RpcClient } from '../../../transport/rpc/rpc-client-contract'
import { HostAgentCliUpdateRow } from './HostAgentCliUpdateRow'
import {
  HostAgentCliUpdateFailureSheet,
  type HostAgentCliUpdateFailure
} from './HostAgentCliUpdateFailureSheet'
import { HostCerudenUpdateSheet } from './HostCerudenUpdateSheet'
import { useHostServerUpdates } from './HostServerUpdateRows'
import { offeredCerudenVersion } from './host-update-snapshot'
import {
  discardHostCerudenUpdate,
  downloadHostCerudenUpdate,
  prepareHostCerudenUpdateSheet,
  readHostCerudenUpdate,
  recheckHostCerudenUpdate,
  restartHostCerudenUpdate,
  settleHostCerudenUpdate
} from './host-ceruden-update'
import { useHostCerudenUpdate } from './use-host-ceruden-update'
import {
  checkHostAgentCliUpdates,
  forgetDoneHostAgentCliUpdates,
  runHostAgentCliUpdate,
  subscribeHostAgentCliUpdateEvents,
  useHostAgentCliUpdates
} from './host-agent-cli-updates'
import { triggerError, triggerSelection } from '../../../platform/haptics/haptics'

type ListedCli = { row: AgentCliUpdateHostRow; updatedTo: string | undefined }

/**
 * The computer's Ceruden version and, when the computer lets a phone update them, its agent CLIs that
 * have a newer release. With nothing to update it is the plain "Ceruden version" row.
 */
export function HostUpdatesSection(props: {
  hostId: string
  hostName: string
  client: RpcClient | null
  online: boolean
  showToast: (message: string) => void
  /** Arrived from a "needs a newer Ceruden" notice: open the update, or say how to update. */
  openUpdate?: boolean
}) {
  const t = useMobileTranslation()
  const colors = useMobileColors()
  const clipboard = useClipboardWriter()
  // The host route already read status; reusing its gates keeps the last version across a drop.
  const { desktopAppVersion, hostCapabilities, hostPlatform, hostUpdateSupport } =
    useHostProtocolGates()
  const cliUpdates = hostCapabilities.includes(AGENT_CLI_UPDATE_MOBILE_RUNTIME_CAPABILITY)
  const { hostId, client, online } = props
  const state = useHostAgentCliUpdates(hostId)
  const [failureAgent, setFailureAgent] = useState<AgentCliUpdateAgent | null>(null)
  const connections = useRpcClientContext()
  const cerudenUpdates = hostCapabilities.includes(REMOTE_SERVER_UPDATE_MOBILE_CAPABILITY)
  const ceruden = useHostCerudenUpdate(hostId)
  const [sheetOpen, setSheetOpen] = useState(false)
  const installed = ceruden.snapshot?.appVersion ?? desktopAppVersion
  const offered = offeredCerudenVersion(ceruden.snapshot)
  const servers = useHostServerUpdates({
    hostId,
    client,
    online,
    hostCapabilities,
    computerVersion: installed,
    computerOffer: offered !== installed ? offered : null,
    computerName: props.hostName,
    showToast: props.showToast
  })

  useEffect(() => {
    forgetDoneHostAgentCliUpdates(hostId)
  }, [hostId])
  // A check during an update answers from before it, so its end is read even under a pushed screen.
  useEffect(() => {
    if (!cliUpdates || !online || !client) {
      return
    }
    return subscribeHostAgentCliUpdateEvents(hostId, client)
  }, [cliUpdates, online, client, hostId])
  // Only while Edit computer is in front: a screen pushed over it must not re-check on a reconnect.
  useFocusEffect(
    useCallback(() => {
      if (cliUpdates && online && client) {
        void checkHostAgentCliUpdates(hostId, client)
      }
      // Reads the computer's own updater only: a check there would also start one on its screen.
      if (cerudenUpdates && online && client) {
        void readHostCerudenUpdate(client, hostId)
      }
    }, [cliUpdates, cerudenUpdates, online, client, hostId])
  )
  const updatedTo = ceruden.entry?.phase === 'updated' ? ceruden.entry.currentVersion : null
  const { showToast } = props
  const foundCurrent = ceruden.entry?.phase === 'current'
  // Found already current (another client updated it): nothing to announce, so nothing to keep once
  // the sheet is closed, whenever that check came back.
  useEffect(() => {
    if (foundCurrent && !sheetOpen) {
      settleHostCerudenUpdate(hostId)
    }
  }, [foundCurrent, sheetOpen, hostId])
  useEffect(() => {
    if (updatedTo && !sheetOpen) {
      showToast(t('host.updates.updatedTo', 'Updated to {{version}}', { version: updatedTo }))
      settleHostCerudenUpdate(hostId)
    }
  }, [updatedTo, sheetOpen, hostId, showToast, t])

  // Runs outlive this screen (up to minutes); a failure buzzes only while Edit computer is shown.
  const shownRef = useRef(true)
  useEffect(() => {
    shownRef.current = true
    return () => {
      shownRef.current = false
    }
  }, [])
  const rows = cliUpdates ? agentCliUpdateHostRows(state) : []
  // An update that landed on this visit keeps its place in the list as "Updated to".
  const listed = cliUpdates
    ? AGENT_CLI_UPDATE_AGENTS.flatMap((agent): ListedCli[] => {
        const row = rows.find((entry) => entry.agent === agent)
        if (row) {
          return [{ row, updatedTo: undefined }]
        }
        const updatedTo = state.done[agent]
        return updatedTo === undefined
          ? []
          : [{ row: { agent, update: null, run: null }, updatedTo }]
      })
    : []
  const anyDone = listed.some((entry) => entry.updatedTo !== undefined)
  const doneNote = t(
    'host.updates.doneNote',
    'Updated rows leave the list next time you open this screen.'
  )
  const startable = rows.filter(agentCliUpdateStartable)
  const running = rows.some(agentCliUpdateBusy)
  const showUpdateAll = startable.length > 1 && !running
  // One tick per tap as the sends start, and one error buzz when any of them fails while this is shown.
  const runUpdates = (agents: readonly AgentCliUpdateAgent[]) => {
    if (!client) {
      return
    }
    triggerSelection()
    void Promise.all(agents.map((agent) => runHostAgentCliUpdate(hostId, client, agent))).then(
      (failed) => {
        if (shownRef.current && failed.some(Boolean)) {
          triggerError()
        }
      }
    )
  }
  const startRun = (agent: AgentCliUpdateAgent) => runUpdates([agent])
  const copy = (command: string) => {
    void clipboard.writeText(command).then(
      () => props.showToast(t('host.updates.commandCopied', 'Command copied')),
      () => props.showToast(t('host.updates.commandNotCopied', 'Couldn’t copy the command'))
    )
  }
  const failureRow = rows.find((row) => row.agent === failureAgent)
  const failure: HostAgentCliUpdateFailure | null =
    failureRow?.run?.phase === 'failed'
      ? {
          agent: failureRow.agent,
          output: failureRow.run.output,
          ...(failureRow.run.command ? { command: failureRow.run.command } : {}),
          retryable: failureRow.update?.runnable === true
        }
      : null

  // A sheet under way keeps its row, even once the computer stops offering the version; a failed one
  // only while the computer is still short of that version, so it never hides a newer offer.
  const entryTarget = ceruden.entry?.targetVersion ?? null
  const entryOutstanding =
    ceruden.entry !== null &&
    ceruden.entry.phase !== 'updated' &&
    ceruden.entry.phase !== 'current' &&
    (ceruden.entry.phase !== 'failed' ||
      (entryTarget !== null && !hasReachedAppVersion(installed ?? '', entryTarget)))
  const latest = entryOutstanding ? entryTarget : offered
  const support = ceruden.snapshot?.support ?? hostUpdateSupport
  const automatic = canUpdateCerudenFromPhone(hostCapabilities, support)
  const cerudenDue = latest !== null && latest !== installed
  // A finished update is settled by the toast that says so, once the sheet is closed.
  const closeSheet = () => setSheetOpen(false)
  const sheet = (
    <HostCerudenUpdateSheet
      visible={sheetOpen}
      hostName={props.hostName}
      update={ceruden}
      online={online}
      onClose={closeSheet}
      onDownload={() => void downloadHostCerudenUpdate(connections, hostId, props.hostName)}
      onRecheck={() => void recheckHostCerudenUpdate(connections, hostId, props.hostName)}
      onRestart={() => void restartHostCerudenUpdate(connections, hostId)}
    />
  )
  const openSheet = () => {
    // A failure the computer has since moved past would hide the newer offer this row shows.
    if (ceruden.entry?.phase === 'failed' && !entryOutstanding) {
      discardHostCerudenUpdate(hostId)
    }
    setSheetOpen(true)
    prepareHostCerudenUpdateSheet(connections, hostId, props.hostName)
  }

  const openedFromNotice = useRef(false)
  useEffect(() => {
    if (props.openUpdate && automatic && cerudenDue && !openedFromNotice.current) {
      openedFromNotice.current = true
      openSheet()
    }
  })

  if (!installed && listed.length === 0 && !servers.anyDue) {
    return null
  }
  const updateSteps =
    hostManualUpdateSteps(support, hostCapabilities, t, hostPlatform) ??
    // Arrived to update with nothing the phone can install: a desktop too old to take it from a
    // phone, or one whose updater hasn't found the version yet, updates from its own window.
    (props.openUpdate && (!automatic || !cerudenDue)
      ? support && support.installMode !== 'interactive'
        ? t('host.edit.updateStepsServer', 'Update Ceruden on the server, then restart it.')
        : t('host.edit.updateStepsDesktop', 'On the computer, open Ceruden and check for updates.')
      : null)
  if (listed.length === 0 && !cerudenDue && !servers.anyDue) {
    const snapshotStatus = ceruden.snapshot?.status
    const upToDate =
      snapshotStatus?.state === 'not-available' &&
      !snapshotStatus.delayedUpdate &&
      support?.automatic === true
    return (
      <>
        <SettingsSection
          footer={updateSteps ?? (upToDate ? t('host.updates.upToDate', 'Up to date') : undefined)}
        >
          <ListRow
            key="version"
            title={t('host.edit.cerudenVersion', 'Ceruden version')}
            value={installed ?? undefined}
          />
        </SettingsSection>
        {/* Stays mounted so a finished update closes itself and says so, once the row stops offering it. */}
        {sheet}
        {servers.sheet}
      </>
    )
  }
  return (
    <>
      <SettingsSection
        title={t('host.updates.title', 'Updates')}
        separatorInset={LIST_LEADING_INSET}
        trailing={
          rows.filter((row) => row.update?.runnable).length > 1 ? (
            // Hidden while updates run, but kept in place so the header doesn't jump.
            <View
              style={{ opacity: showUpdateAll ? 1 : 0 }}
              pointerEvents={showUpdateAll ? 'auto' : 'none'}
              aria-hidden={!showUpdateAll}
              accessibilityElementsHidden={!showUpdateAll}
              importantForAccessibility={showUpdateAll ? 'auto' : 'no-hide-descendants'}
            >
              <MobileBotTextButton
                accent
                label={t('host.updates.updateAll', 'Update all')}
                disabled={!online}
                onPress={() => runUpdates(startable.map((row) => row.agent))}
              />
            </View>
          ) : undefined
        }
        footer={
          // How to update Ceruden stays when a CLI update finishes beside it.
          updateSteps && anyDone ? (
            <>
              <SettingsNote>{updateSteps}</SettingsNote>
              <SettingsNote>{doneNote}</SettingsNote>
            </>
          ) : anyDone ? (
            doneNote
          ) : (
            (updateSteps ?? undefined)
          )
        }
      >
        {installed ? (
          <ListRow
            key="ceruden"
            title={t('host.updates.ceruden', 'Ceruden')}
            leading={<CerudenLogo size={13} />}
            subtitle={
              cerudenDue
                ? t('host.updates.versions', '{{installed}} → {{latest}}', {
                    installed,
                    latest
                  })
                : installed
            }
            {...(cerudenDue && automatic
              ? {
                  value: t('host.updates.update', 'Update'),
                  valueColor: colors.accentBlue,
                  onPress: openSheet
                }
              : {})}
          />
        ) : null}
        {servers.rows}
        {listed.map(({ row, updatedTo }) => (
          <HostAgentCliUpdateRow
            key={row.agent}
            row={row}
            updatedTo={updatedTo}
            online={online}
            onUpdate={() => startRun(row.agent)}
            onCopy={copy}
            onOpenFailure={() => setFailureAgent(row.agent)}
          />
        ))}
      </SettingsSection>
      {sheet}
      {servers.sheet}
      <HostAgentCliUpdateFailureSheet
        failure={failure}
        hostName={props.hostName}
        online={online}
        onClose={() => setFailureAgent(null)}
        onCopy={copy}
        onTryAgain={(agent) => {
          setFailureAgent(null)
          startRun(agent)
        }}
      />
    </>
  )
}
