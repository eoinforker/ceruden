import type { NewBotSheetProps } from './new-bot-sheet-props'
import { useState } from 'react'
import { View } from 'react-native'
import { BottomDrawer } from '../components/bottom-drawer/BottomDrawer'
import { BottomDrawerModalHost } from '../components/bottom-drawer/bottom-drawer-modal-host'
import { MessageBox } from '../components/composer-input/MessageBox'
import { TextField } from '../components/composer-input/TextField'
import { ListGroup, ListRow } from '../components/list/ListGroup'
import { SheetHeader } from '../components/nav-bar/SheetHeader'
import { useMobileTranslation } from '../i18n/use-mobile-translation'
import { triggerError, triggerSuccess } from '../platform/haptics/haptics'
import { SettingsNote, SettingsSection } from '../settings/settings-screen-frame'
import { spacing } from '../theme/mobile-theme'
import { themedStyleSheet, useThemedStyles } from '../theme/themed-styles'
import { isBotMascotId, mascotAvatar, randomMascotAvatar } from '../../../src/shared/bot-avatar'
import {
  BOT_PURPOSE_MAX_LENGTH,
  proposalCreateParams,
  templateLook,
  type BotProposal
} from '../../../src/shared/bots/bot-proposal'
import { botTemplate } from '../../../src/shared/bots/bot-templates'
import { botTemplateWord } from '../../../src/shared/bots/bot-template-text'
import { MobileBotTemplatesSheet, startTemplatePick } from './MobileBotTemplatesSheet'
import { MobileBotImportSheet, type BotImportFrom } from './MobileBotImportSheet'
import { MobileBotShareReceiveSheet } from './sharing/MobileBotShareReceiveSheet'
import { useBotImportSources } from './bot-import-host-reads'
import { botImportNudge } from '../../../src/shared/bots/bot-import'
import { BOT_NAME_MAX_LENGTH, type BotAgent } from '../../../src/shared/bot-types'
import { botCreate } from './bot-sheet-operations'
import { mobileBotAvatarSource } from './host-bot-row-facts'
import { groupFieldStylesSheet } from '../components/composer-input/composer-input-styles'
import {
  newBotComputerNote,
  NewBotAgentRow,
  NewBotAskedAgentNote,
  keptAgent,
  NewBotAgentSheet,
  NewBotComputerSheet,
  NewBotPicture,
  NewBotImportUpdateNotice,
  NewBotPurposeUpdateNotice,
  isOlderHostPurposeRefusal,
  NewBotRunsOnRow,
  useNewBotAgentChoices,
  useOtherCerudenAccount
} from './MobileNewBotPickers'

/** New bot from the Bots list: the desktop dialog's picture, name, agent and computer. Each opening
 *  gets its own form, so a template picked and cancelled never carries into the next New bot, and a
 *  late answer lands on a form that is gone. */
export function MobileNewBotSheet(props: NewBotSheetProps) {
  const [form, setForm] = useState({ open: props.visible, key: 0 })
  if (form.open !== props.visible) {
    setForm({ open: props.visible, key: props.visible ? form.key + 1 : form.key })
  }
  return <NewBotForm key={form.key} {...props} />
}

function NewBotForm(props: NewBotSheetProps) {
  const groupFieldStyles = useThemedStyles(groupFieldStylesSheet)
  const styles = useThemedStyles(stylesSheet)
  const t = useMobileTranslation()
  const { seed } = props
  const [start] = useState(() =>
    startTemplatePick(
      props.startTemplateId,
      props.computerId ? props.botsOn(props.computerId) : [],
      t
    )
  )
  const [name, setName] = useState((seed ?? start)?.proposal.name ?? '')
  const [purpose, setPurpose] = useState('')
  const [computerId, setComputerId] = useState(props.computerId)
  // The owner's own pick; until then the seed's agent (`keptAgent`).
  const [picked, setPicked] = useState<BotAgent | undefined>()
  const startMascot = (seed ?? start)?.proposal.mascot
  const [avatar, setAvatar] = useState(() =>
    startMascot && isBotMascotId(startMascot) ? mascotAvatar(startMascot) : randomMascotAvatar(null)
  )
  const [creating, setCreating] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // The computer refused a longer purpose because its Ceruden is older: the update notice, not an error.
  const [purposeRefusedBy, setPurposeRefusedBy] = useState<string | null>(null)
  // From a template: its purpose seeds the bot's SOUL.md.
  const [proposal, setProposal] = useState<{ value: BotProposal; origin: string } | null>(
    seed
      ? { value: seed.proposal, origin: seed.origin }
      : start && { value: start.proposal, origin: start.origin }
  )
  const [picking, setPicking] = useState<'template' | 'computer' | 'agent' | null>(null)
  // While the computer makes the bot the form stays as it is, as the desktop dialog does.
  const pick = (next: 'template' | 'computer' | 'agent') => {
    if (!creating) {
      setPicking(next)
    }
  }
  // Import from another app stays under the computer and agent pickers it opens.
  const [importing, setImporting] = useState(false)
  // From a link stays under the computer and agent pickers it opens.
  const [receiving, setReceiving] = useState(false)
  const listed = props.computers.find((entry) => entry.id === computerId)
  // A chosen computer that drops out keeps its name, unreachable, so Runs on can move the draft.
  const [lastChosen, setLastChosen] = useState(listed)
  if (listed && listed !== lastChosen) {
    setLastChosen(listed)
  }
  const computer = listed ?? (computerId === lastChosen?.id ? lastChosen : undefined)
  const client = listed && listed.refusal === undefined ? props.clientFor(listed.id) : null
  const answer = useNewBotAgentChoices(client)
  const choices = answer?.agents ?? null
  const importRead = useBotImportSources(seed ? null : client)
  const nudge = importRead.status === 'ready' ? botImportNudge(importRead.sources) : null
  // The kept agent moves to the computer's default (else by rank) when it lacks it, as does none
  // kept; until it answers, the kept one shows.
  const kept = keptAgent(picked, seed, answer)
  const agent = kept ?? answer?.defaultAgent ?? choices?.[0] ?? 'claude'
  const otherAccount = useOtherCerudenAccount(
    computer?.hostId.startsWith('runtime:') ? client : null,
    computer ? props.pairedClientFor(computer.id) : null
  )
  // Runs on shows when there is another computer to pick, and, locked, for a seed's pinned one.
  const choosesComputer = props.computers.length > 1 || seed !== undefined || !listed
  const trimmed = name.trim()
  const template = botTemplate(proposal?.value.templateId)
  const avatarColor = templateLook(proposal?.value, avatar).color
  // Until the computer says which agents it has, or when it has none, it makes no bot, as the desktop's New bot.
  const agentsReady = client !== null && choices !== null && choices.length > 0
  const ready = trimmed.length > 0 && agentsReady

  // An import names its bot on its own page.
  const create = async (imported?: { name: string; importFrom: BotImportFrom }) => {
    if (!(imported ? agentsReady : ready) || creating || !client || !computer) {
      return
    }
    setCreating(true)
    setError(null)
    setPurposeRefusedBy(null)
    // A typed purpose seeds SOUL.md as a template's does.
    const made = proposal?.value ?? { name: trimmed, purpose: purpose.trim() }
    try {
      const { bot } = botCreate.interpret(
        await botCreate.request(
          client,
          imported
            ? { name: imported.name, agent, avatar, importFrom: imported.importFrom }
            : {
                // A workspace with no note or branch words seeds no purpose: a plain bot, as on the desktop.
                ...(made.purpose.trim()
                  ? proposalCreateParams({ ...made, name: trimmed }, agent, {
                      templatePackages: computer?.templatePackages === true,
                      templateNameShown: template
                        ? botTemplateWord(template, 'name', t)
                        : undefined,
                      ...(seed?.fromOffer ? { fromOffer: seed.fromOffer } : {})
                    })
                  : { name: trimmed, agent }),
                avatar,
                ...(avatarColor && computer?.templatePackages ? { avatarColor } : {}),
                ...(seed?.takingOver ? { takingOver: true as const } : {})
              }
        )
      )
      setName('')
      setPurpose('')
      setProposal(null)
      setAvatar(randomMascotAvatar(null))
      triggerSuccess()
      props.onCreated(bot, computer)
    } catch (error) {
      triggerError()
      if (isOlderHostPurposeRefusal(error, made.purpose)) {
        setPurposeRefusedBy(computer.id)
        return
      }
      setError(
        error instanceof Error ? error.message : t('bots.new.failed', 'Couldn’t create the bot')
      )
    } finally {
      setCreating(false)
    }
  }

  const leaveImport = () => {
    setError(null)
    setImporting(false)
  }
  const pictureView = (
    <NewBotPicture
      avatar={mobileBotAvatarSource({ name, avatar, avatarColor })}
      onShuffle={() => setAvatar(randomMascotAvatar(avatar))}
    />
  )
  const pickerRows = [
    ...(choosesComputer
      ? [
          <NewBotRunsOnRow
            key="runs-on"
            computer={computer}
            locked={seed !== undefined || Boolean(proposal?.value.worktrees?.length)}
            onPick={() => pick('computer')}
          />
        ]
      : []),
    <NewBotAgentRow
      key="agent"
      agent={choices?.length === 0 ? null : agent}
      loading={client !== null && choices === null}
      onPick={() => pick('agent')}
    />
  ]
  const note = newBotComputerNote(t, {
    host: computer?.label ?? '',
    reachable: client !== null,
    otherAccount,
    noAgents: choices?.length === 0
  })
  const pickerNote = note ? <SettingsNote>{note}</SettingsNote> : null

  return (
    // iOS cannot present over a closing sibling Modal; the form and its pickers share one.
    <BottomDrawerModalHost>
      <MobileBotTemplatesSheet
        visible={props.visible && picking === 'template'}
        botNames={
          picking === 'template' && computer ? props.botsOn(computer.id).map((bot) => bot.name) : []
        }
        onClose={() => setPicking(null)}
        onPick={(pick) => {
          setPicking(null)
          if ('blank' in pick) {
            setProposal(null)
            return
          }
          setProposal({ value: pick.proposal, origin: pick.origin })
          setName(pick.proposal.name)
          if (pick.proposal.mascot) {
            setAvatar(mascotAvatar(pick.proposal.mascot))
          }
        }}
      />
      <NewBotComputerSheet
        visible={props.visible && picking === 'computer'}
        computers={props.computers}
        chosen={computerId}
        onPick={setComputerId}
        onClose={() => setPicking(null)}
      />
      <NewBotAgentSheet
        visible={props.visible && picking === 'agent'}
        hostLabel={computer?.label ?? ''}
        agents={choices?.length ? choices : [agent]}
        chosen={agent}
        onPick={setPicked}
        onClose={() => setPicking(null)}
      />
      <MobileBotImportSheet
        // A folder or pick from one computer never goes to another.
        key={computerId ?? ''}
        visible={props.visible && importing && picking === null}
        hostLabel={computer?.label ?? ''}
        updateNotice={<NewBotImportUpdateNotice computer={computer} />}
        client={client}
        read={importRead}
        picture={pictureView}
        pickerRows={pickerRows}
        pickerNote={pickerNote}
        ready={agentsReady}
        bots={computer ? props.botsOn(computer.id) : []}
        onUpdate={
          props.onOpenBot && computer
            ? (bot, draft) => props.onOpenBot?.(bot, computer, draft)
            : null
        }
        creating={creating}
        error={error}
        onBack={leaveImport}
        onClose={leaveImport}
        onAfterClose={props.onAfterClose}
        onCreate={(importName, importFrom) => void create({ name: importName, importFrom })}
      />
      {props.onOpenBot ? (
        <MobileBotShareReceiveSheet
          visible={props.visible && receiving && picking === null}
          client={client}
          bots={computer ? props.botsOn(computer.id) : []}
          agent={agent}
          pickerRows={pickerRows}
          pickerNote={pickerNote}
          ready={agentsReady}
          onBack={() => setReceiving(false)}
          onClose={props.onClose}
          onAfterClose={props.onAfterClose}
          onCreated={(bot) => computer && props.onCreated(bot, computer)}
          onOpenBot={(bot) => computer && props.onOpenBot?.(bot, computer)}
        />
      ) : null}
      <BottomDrawer
        visible={props.visible && !importing && !receiving && picking === null}
        dismissible={!creating}
        onClose={props.onClose}
        onAfterClose={props.onAfterClose}
      >
        <SheetHeader
          title={t('bots.new.title', 'New bot')}
          {...(proposal || !choosesComputer
            ? {
                subtitle: proposal
                  ? proposal.origin
                  : t('bots.new.runsOnHost', 'Runs on {{host}}', { host: computer?.label ?? '' })
              }
            : {})}
          leading={{
            label: t('common.cancel', 'Cancel'),
            onPress: props.onClose,
            disabled: creating
          }}
          trailing={{
            label: t('bots.new.create', 'Create'),
            onPress: () => void create(),
            disabled: !ready,
            busy: creating
          }}
        />
        <View style={styles.picture}>{pictureView}</View>
        <ListGroup>
          <TextField
            key="name"
            value={name}
            onChangeText={setName}
            placeholder={t('bots.new.namePlaceholder', 'Name your bot')}
            maxLength={BOT_NAME_MAX_LENGTH}
            autoFocus
            autoCorrect={false}
            returnKeyType="done"
            onSubmitEditing={() => void create()}
            style={groupFieldStyles.line}
          />
          {proposal ? null : (
            <MessageBox
              key="purpose"
              value={purpose}
              onChangeText={setPurpose}
              maxLength={BOT_PURPOSE_MAX_LENGTH}
              placeholder={t('bots.new.purposePlaceholder', 'Who it is and what it does')}
              accessibilityLabel={t('bots.new.purposeLabel', 'Identity')}
              style={groupFieldStyles.lines}
            />
          )}
          {pickerRows}
        </ListGroup>
        {pickerNote}
        <NewBotAskedAgentNote seed={seed} picked={picked} answer={answer} on={computer?.label} />
        {proposal?.value.worktrees?.length ? (
          <SettingsNote>
            {t('bots.new.takesOverList', 'Takes over {{names}}. Their agents keep running.', {
              names: proposal.value.worktrees.map((entry) => entry.name).join(', ')
            })}
          </SettingsNote>
        ) : null}
        <NewBotPurposeUpdateNotice computer={computer} refusedBy={purposeRefusedBy} />
        {error ? <SettingsNote error>{error}</SettingsNote> : null}
        {proposal ? null : (
          <SettingsSection>
            <ListRow
              key="template"
              title={t('bots.new.fromTemplate', 'Use template')}
              navigates
              onPress={() => pick('template')}
            />
            {/* Only a computer that lists other apps' bots takes `importFrom`; an older one drops it. */}
            {importRead.status !== 'ready' ? null : (
              <ListRow
                key="import"
                title={t('bots.import.title', 'Import from another app')}
                {...(nudge
                  ? {
                      subtitle:
                        nudge.count === 1
                          ? t('bots.import.nudgeOne', 'We found a bot in {{app}}.', {
                              app: nudge.label
                            })
                          : t('bots.import.nudgeMany', 'We found {{count}} bots in {{app}}.', {
                              count: nudge.count,
                              app: nudge.label
                            })
                    }
                  : {})}
                navigates
                onPress={() => {
                  if (!creating) {
                    setError(null)
                    setImporting(true)
                  }
                }}
              />
            )}
            {props.onOpenBot && !seed ? (
              <ListRow
                key="link"
                title={t('bots.share.receive.fromLink', 'From a link')}
                navigates
                busy={creating}
                onPress={() => setReceiving(true)}
              />
            ) : null}
          </SettingsSection>
        )}
      </BottomDrawer>
    </BottomDrawerModalHost>
  )
}

const stylesSheet = themedStyleSheet(() => ({
  picture: { alignItems: 'center', paddingTop: spacing.sm, paddingBottom: spacing.lg }
}))
