// A running bot chat hears of outside memory changes and receipts its own committed writes.
import type { AgentJournalMessageItem } from '../../shared/agent-session/journal/agent-session-journal-types'
import {
  type BotMemoryTopics,
  botTurnFingerprint as fingerprint,
  readBotMemoryTopics
} from './bot-turn-memory-update'
import type { BotRecentChatsSection } from './bot-recent-chats'
import { type BotTurnNote, type BotTurnNoteRead, withNoteGiven } from './bot-active-work'
import {
  type BotTurnLinkedSkills,
  linkedProjectsKey,
  linkedSkillsUpdate as skillsUpdate,
  NO_BOT_TURN_LINKED_SKILLS,
  relinkedSkills
} from './bot-turn-linked-skills'
import type { BotTurnContext, BotFirstRun, Held } from './bot-turn-context-types'
import type { StructuredAgentSessionTurnContextPlan as TurnPlan } from '../native-chat/agent-session-wire/structured-agent-session-turn-context'
import {
  botLaunchedInstructions,
  currentBotRules,
  withBotRulesUpdate
} from './bot-turn-rules-update'
import {
  type BotTurnGiven as Given,
  botTurnHomeUpdate,
  botTurnMemoryStart,
  clearedBotTurnFiles,
  createBotTurnEndWait,
  launchedBotTurnGiven,
  rewoundBotTurnFiles
} from './bot-turn-given'
import { NO_BOT_CHAT_JOURNAL } from './bot-turn-rows'
import { endBotTurnMemory } from './bot-turn-end-memory'
import { readBotHomeFiles } from './bot-preamble'
import { botTurnFirstRunRules, carriesBotFirstRunRules } from './bot-turn-first-run'
import { botMemoryOwner, isCerudenManagedMemory } from '../../shared/bots/bot-memory-owner'
import { isBackgroundRunSession } from './bot-background-run'
import type { BotHomeFilesystem } from './bot-home'
import { type BotMemoryRecord, createBotMemoryRecord } from './bot-memory-record'

export type { BotTurnContext } from './bot-turn-context-types'

const NO_FIRST_RUN: BotFirstRun = { active: () => false, turnReplied: () => null }
const EMPTY_TOPICS: BotMemoryTopics = new Map()
const noteContextKeys = (note: BotTurnNote | null) => ({
  ...(note?.idleKey ? { idleItems: note.idleKey } : {}),
  ...(note?.turns ? { personTurns: note.turns } : {})
})

export function createBotTurnContext(
  fs: Pick<BotHomeFilesystem, 'readText' | 'replaceText' | 'writeText'> &
    Partial<Pick<BotHomeFilesystem, 'listNames' | 'statFile' | 'makeDirectory' | 'fileMissing'>>,
  /** A new bot's first run in a session: its rules ride each turn there, until the owner's turn ends. */
  firstRun: BotFirstRun = NO_FIRST_RUN,
  /** Any conversation's rows, so a turn end hears of outside turns still running beside it. */
  chats = NO_BOT_CHAT_JOURNAL,
  /** Which worker a turn's conversation handed its code work to. */
  workNote: (
    sessionId: string,
    message: AgentJournalMessageItem,
    botId: string
  ) => Promise<string | null> = async () => null,
  /** Each bot's MEMORY.md as Ceruden last recorded it, which Forget also updates. */
  record: Pick<
    BotMemoryRecord,
    'started' | 'version' | 'changedBesides' | 'removedSince' | 'after' | 'noted' | 'history'
  > = createBotMemoryRecord(fs),
  linkedSkills: BotTurnLinkedSkills = NO_BOT_TURN_LINKED_SKILLS,
  /** What the bot's other chats did lately, as this turn's message may hear of it. */
  recentChats: (
    botId: string,
    sessionId: string
  ) => Promise<BotRecentChatsSection | null> = async () => null,
  /** Idle work for this chat and, outside automation runs, its owner-question reminders. */
  unansweredQuestionNote: BotTurnNoteRead = async () => null,
  /** Current metadata, so a rename, work-style, or memory-owner change reaches already-running chats. */
  currentBot: (botId: string) => Parameters<typeof currentBotRules>[1] = () => null,
  turnEndWaitMs?: number,
  /** True for autonomous background runs whose direct MEMORY.md edits must be quarantined. */
  isBackgroundRun: (sessionId: string) => boolean = isBackgroundRunSession
): BotTurnContext {
  const readTopics = (folder: string): Promise<BotMemoryTopics> => readBotMemoryTopics(fs, folder)
  const memoryOwnerOf = (botId: string) => botMemoryOwner(currentBot(botId))
  const isCerudenMemory = (botId: string) => isCerudenManagedMemory(currentBot(botId))
  // Per session, in memory: after a host restart, `launched` says what the relaunched agent read.
  const given = new Map<string, Given>()
  const compactions = new Map<string, number>()
  const compactionGeneration = (sessionId: string) => compactions.get(sessionId) ?? 0
  const turnEnd = createBotTurnEndWait(given, turnEndWaitMs)
  const firstRunEnd = createBotTurnEndWait(given, turnEndWaitMs)
  const storedAfterTurn = async (sessionId: string) => {
    await Promise.all([turnEnd.stored(sessionId), firstRunEnd.stored(sessionId)])
    return given.get(sessionId)
  }
  const update = (sessionId: string, fields: Partial<Omit<Given, 'botId' | 'folder'>>): void => {
    const entry = given.get(sessionId)
    if (entry) {
      given.set(sessionId, { ...entry, ...fields })
    }
  }
  const turnEndMemory = {
    fs,
    chats,
    record,
    given,
    update,
    readTopics,
    compactionGeneration,
    memoryOwner: memoryOwnerOf,
    isBackgroundRun
  }
  const markTurnActive = (
    sessionId: string,
    extra?: Partial<Omit<Given, 'botId' | 'folder'>>
  ): void => {
    const entry = given.get(sessionId)
    if (entry) {
      update(sessionId, { ...extra, turnEpoch: entry.turnEpoch + 1, turnActive: true })
    }
  }
  /** A project linked or unlinked since launch makes the list the agent should have now. */
  const relinked = async (sessionId: string, entry: Given): Promise<Given> => {
    const next = await relinkedSkills(linkedSkills, sessionId, entry)
    if (next) {
      update(sessionId, next)
    }
    return given.get(sessionId) ?? entry
  }
  /** Ceruden's Tools and Rules, under the bot's current name, go first, where they outrank memory. */
  const withCerudenRules = (sessionId: string, entry: Given, held: Held, plan: TurnPlan | null) => {
    const known = currentBotRules(entry.cerudenRules, currentBot(entry.botId))
    return withBotRulesUpdate(known, held, plan, (cerudenRules) =>
      update(sessionId, { cerudenRules })
    )
  }
  const takeTurn = (
    sessionId: string,
    gen: number,
    unanswered: BotTurnNote | null,
    fields: () => Partial<Omit<Given, 'botId' | 'folder'>>
  ) =>
    withNoteGiven(unanswered, () => {
      if ((compactions.get(sessionId) ?? 0) === gen) {
        update(sessionId, fields())
      }
    })
  const planTurn = async (
    sessionId: string,
    message: AgentJournalMessageItem,
    held: Held,
    clientMessageId: string | undefined,
    personTurn: boolean
  ): Promise<TurnPlan | null> => {
    const stored = await storedAfterTurn(sessionId)
    if (!stored) {
      return null
    }
    const gen = compactions.get(sessionId) ?? 0
    update(sessionId, rewoundBotTurnFiles(stored, held))
    const recorded = given.get(sessionId) ?? stored
    const skipMemory = !isCerudenMemory(stored.botId)
    const receiptVersion = record.version(stored.botId)
    const [entry, files, work, topics, recent, unanswered] = await Promise.all([
      relinked(sessionId, stored),
      readBotHomeFiles(fs, stored.folder),
      personTurn ? workNote(sessionId, message, stored.botId).catch(() => null) : null,
      skipMemory ? Promise.resolve(EMPTY_TOPICS) : readTopics(stored.folder),
      personTurn ? recentChats(stored.botId, sessionId).catch(() => null) : null,
      unansweredQuestionNote(sessionId, stored.botId, message, clientMessageId, recorded).catch(
        () => null
      )
    ])
    update(sessionId, botTurnMemoryStart(entry, files, topics, receiptVersion, skipMemory))
    const home = botTurnHomeUpdate(entry, files, topics, receiptVersion, personTurn, { skipMemory })
    const skillsNow = skillsUpdate(entry)
    const rules = carriesBotFirstRunRules(message)
      ? await botTurnFirstRunRules(fs, firstRun, sessionId, entry, files.soul)
      : null
    const recentKey = recent ? fingerprint(recent.key) : null
    const others = recent && recentKey !== entry.recentChats ? recent.text : null
    const nextRecent =
      recentKey && recentKey !== entry.recentChats ? { recentChats: recentKey } : undefined
    const noteKeys = noteContextKeys(unanswered)
    const botContextKeys =
      home.contextKeys || nextRecent || Object.keys(noteKeys).length > 0
        ? { ...home.contextKeys, ...nextRecent, ...noteKeys }
        : undefined
    const text = [rules, ...home.updates, skillsNow?.text, others, work, unanswered?.text].filter(
      Boolean
    )
    const plan =
      text.length === 0 && !unanswered
        ? null
        : {
            text: text.join('\n\n'),
            ...(home.note ? { note: home.note } : {}),
            ...(botContextKeys ? { botContextKeys } : {}),
            given: takeTurn(sessionId, gen, unanswered, () => ({
              ...home.given(),
              ...(rules ? { firstRunRulesGiven: true } : {}),
              ...(recentKey ? { recentChats: recentKey } : {}),
              ...(skillsNow ? { skills: skillsNow.skills } : {}),
              ...noteKeys
            }))
          }
    return withCerudenRules(sessionId, entry, held, plan)
  }
  return {
    launched: (sessionId, botId, folder, files, delivered, cerudenRules, resumed, recordedKeys) => {
      if (!resumed) {
        turnEnd.clear(sessionId)
        firstRunEnd.clear(sessionId)
      }
      const skipMemory = cerudenRules.memoryOwner === 'agent' || !isCerudenMemory(botId)
      if (!skipMemory) {
        record.started(botId, files.memory)
      }
      given.set(
        sessionId,
        launchedBotTurnGiven({
          botId,
          folder,
          files,
          delivered,
          memoryRecord: record.version(botId),
          skillProjects: linkedProjectsKey(
            linkedSkills.launchScanned(sessionId),
            linkedSkills.launchDisabledSkills?.(sessionId)
          ),
          cerudenRules,
          prior: given.get(sessionId),
          resumed,
          recordedKeys
        })
      )
      // A resumed conversation keeps the memory/ it saw, so its first turn tells what changed since.
      // Otherwise what memory/ held at launch is what the agent can have read; a turn before this lands
      // takes it.
      if (skipMemory || given.get(sessionId)?.topics) {
        return
      }
      void readTopics(folder).then((topics) => {
        if (given.get(sessionId)?.topics === null) {
          update(sessionId, { topics })
        }
      })
    },
    linkedSkillsLaunched: (sessionId, section, delivered) =>
      update(sessionId, { skillsNow: section, skills: delivered ? fingerprint(section) : null }),
    // A worker's report or an attachment starts turns too; outside changes to the bot's files and the
    // skills replacement must not wait for a person's words.
    launchedInstructions: (sessionId) => {
      const entry = given.get(sessionId)
      return entry
        ? { ...botLaunchedInstructions(entry.cerudenRules), botContextKeys: entry.launchedHomeKeys }
        : null
    },
    compacted: (sessionId) => {
      compactions.set(sessionId, (compactions.get(sessionId) ?? 0) + 1)
      const entry = given.get(sessionId)
      if (entry) {
        update(sessionId, clearedBotTurnFiles(entry))
      }
    },
    compactionGeneration,
    launchUpdate: (sessionId, message, held) =>
      planTurn(sessionId, message, held, undefined, false),
    plan: (sessionId, message, held, clientMessageId) =>
      planTurn(sessionId, message, held, clientMessageId, true),
    handedOver: (sessionId) =>
      markTurnActive(sessionId, { memoryAtStart: null, topicsAtStart: null, receiptAtStart: null }),
    turnRunning: (sessionId) => markTurnActive(sessionId),
    turnReplied: (sessionId, turnId, readItems) => {
      const entry = given.get(sessionId)
      const done = entry?.firstRunRulesGiven
        ? firstRun.turnReplied(entry.botId, sessionId, turnId, readItems)
        : null
      if (done) {
        firstRunEnd.track(sessionId, done)
      }
    },
    turnEnded: (sessionId, turnId, readItems, writeNote, _ended, recordBotContextKeys) => {
      const done = endBotTurnMemory(
        turnEndMemory,
        sessionId,
        turnId,
        readItems,
        writeNote,
        recordBotContextKeys
      )
      if (done) {
        turnEnd.track(sessionId, done)
      }
    }
  }
}
