// Untrusted background-run memory-write quarantine: prevents autonomous background runs from
// directly mutating MEMORY.md and stages proposed memory notes into memory/proposed.md for review.
import { join } from 'node:path'
import {
  type BotMemoryChange,
  botMemoryChange,
  botMemoryDate,
  isEmptyBotMemoryChange,
  parseBotMemoryFacts
} from '../../shared/bot-memory-lines'
import { BOT_MEMORY_PROPOSED_FILE } from '../../shared/bots/bot-memory-owner'
import type { BotHomeFilesystem } from './bot-home'

const REWRITE_ATTEMPTS = 3
const EMPTY_CHANGE: BotMemoryChange = { added: [], removed: [] }

export const BACKGROUND_MEMORY_QUARANTINE_ERROR =
  'Background runs cannot directly modify MEMORY.md. Proposed memory changes are quarantined in memory/proposed.md for review.'

const PROPOSED_HEADER = [
  '# Proposed memory notes',
  '',
  'Notes proposed by autonomous background runs are quarantined here instead of modifying MEMORY.md directly. Review before promoting to MEMORY.md.'
].join('\n')

export type QuarantineFilesystem = Pick<
  BotHomeFilesystem,
  'readText' | 'replaceText' | 'writeText'
> &
  Partial<Pick<BotHomeFilesystem, 'makeDirectory'>>

export type ProposedMemoryNote = {
  sessionId: string
  recordedAt?: string
  added?: readonly string[]
  removed?: readonly string[]
  reason?: string
}

export type QuarantinedBackgroundMemoryWrite = {
  quarantined: boolean
  text: string
  proposed: BotMemoryChange
  proposedPath: string | null
}

function normalizeFactLine(line: string): string {
  const parsed = parseBotMemoryFacts(line)[0]?.text
  const text = (parsed ?? line).replace(/\r?\n/g, ' ').replace(/\s+/g, ' ').trim()
  return text
}

/** Formats a single quarantined proposal entry in clean Markdown for owner or main-thread review. */
export function formatProposedMemoryEntry(note: ProposedMemoryNote): string | null {
  const added = (note.added ?? []).map(normalizeFactLine).filter((line) => line.length > 0)
  const removed = (note.removed ?? []).map(normalizeFactLine).filter((line) => line.length > 0)
  if (added.length === 0 && removed.length === 0) {
    return null
  }
  const date = note.recordedAt ?? botMemoryDate(new Date())
  const header = `## ${date} (background run ${note.sessionId})`
  const lines = [
    header,
    ...(note.reason ? [`Reason: ${note.reason}`] : []),
    ...added.map((fact) => `- Proposed add: ${fact}`),
    ...removed.map((fact) => `- Proposed remove: ${fact}`)
  ]
  return lines.join('\n')
}

/** Appends a quarantined memory proposal entry to memory/proposed.md. Returns its path when written. */
export async function recordBackgroundProposedMemoryChange(
  fs: QuarantineFilesystem,
  folder: string,
  note: ProposedMemoryNote
): Promise<string | null> {
  const entry = formatProposedMemoryEntry(note)
  if (!entry) {
    return null
  }
  const dir = join(folder, 'memory')
  const path = join(dir, BOT_MEMORY_PROPOSED_FILE)
  try {
    await fs.makeDirectory?.(dir)
    for (let attempt = 0; attempt < REWRITE_ATTEMPTS; attempt += 1) {
      const existing = await fs.readText(path)
      const next =
        existing === null || existing.trim() === ''
          ? `${PROPOSED_HEADER}\n\n${entry}\n`
          : `${existing.trimEnd()}\n\n${entry}\n`
      const wrote =
        existing === null
          ? await fs.writeText(path, next, { exclusive: true })
          : await fs.replaceText(path, existing, next)
      if (wrote) {
        return path
      }
    }
    return null
  } catch (error) {
    console.warn('[bots] could not record quarantined background memory proposal', error)
    return null
  }
}

/** Reads staged background-run memory proposals from memory/proposed.md, or null if absent. */
export async function readProposedMemoryNotes(
  fs: Pick<BotHomeFilesystem, 'readText'>,
  folder: string
): Promise<string | null> {
  return fs.readText(join(folder, 'memory', BOT_MEMORY_PROPOSED_FILE))
}

/**
 * Reverts any direct MEMORY.md edits made during an untrusted background run back to `baseline`,
 * and stages the attempted additions or removals in memory/proposed.md for main-thread or user review.
 */
export async function quarantineBackgroundMemoryWrite(
  fs: QuarantineFilesystem,
  input: {
    folder: string
    sessionId: string
    baseline: string
    recordedAt?: string
  }
): Promise<QuarantinedBackgroundMemoryWrite> {
  const memoryPath = join(input.folder, 'MEMORY.md')
  for (let attempt = 0; attempt < REWRITE_ATTEMPTS; attempt += 1) {
    const current = await fs.readText(memoryPath)
    if (current === null || current === input.baseline) {
      return {
        quarantined: false,
        text: current ?? input.baseline,
        proposed: EMPTY_CHANGE,
        proposedPath: null
      }
    }
    const proposed = botMemoryChange(input.baseline, current)
    const reverted = await fs.replaceText(memoryPath, current, input.baseline)
    if (!reverted) {
      continue
    }
    const proposedPath = !isEmptyBotMemoryChange(proposed)
      ? await recordBackgroundProposedMemoryChange(fs, input.folder, {
          sessionId: input.sessionId,
          recordedAt: input.recordedAt,
          added: proposed.added.map(({ line }) => line),
          removed: proposed.removed.map(({ line }) => line)
        })
      : null
    return {
      quarantined: true,
      text: input.baseline,
      proposed,
      proposedPath
    }
  }
  return {
    quarantined: false,
    text: input.baseline,
    proposed: EMPTY_CHANGE,
    proposedPath: null
  }
}

/** Handles turn-end settlement when Ceruden memory is skipped (agent-managed) or quarantined (background run). */
export async function settleSkippedMemoryTurnEnd(input: {
  fs: QuarantineFilesystem
  folder: string
  sessionId: string
  agentManaged: boolean
  baseline: string
  scanned: number
  uncompacted: boolean
  soulEdit: { text: string | null } | null
  hasSoul: boolean
  settledAt: number | null
  fingerprint: (text: string | null) => string
  update: (fields: {
    scannedThrough: number
    lastTurnCompletedAt?: number
    turnActive?: boolean
    soul?: string
  }) => void
  recordBotContextKeys?: (keys: { soul: string }) => void
}): Promise<{ text: string; writer: string } | undefined> {
  if (!input.agentManaged) {
    await quarantineBackgroundMemoryWrite(input.fs, {
      folder: input.folder,
      sessionId: input.sessionId,
      baseline: input.baseline
    })
  }
  const soulText = input.soulEdit
    ? (input.soulEdit.text ?? (await input.fs.readText(join(input.folder, 'SOUL.md'))))
    : null
  const ownSoul =
    input.uncompacted && input.soulEdit !== null && input.hasSoul
      ? input.fingerprint(soulText)
      : null
  input.update({
    scannedThrough: input.scanned,
    ...(input.settledAt !== null
      ? { lastTurnCompletedAt: input.settledAt, turnActive: false }
      : {}),
    ...(ownSoul !== null ? { soul: ownSoul } : {})
  })
  if (input.uncompacted && ownSoul !== null) {
    input.recordBotContextKeys?.({ soul: ownSoul })
  }
  return input.agentManaged ? undefined : { text: input.baseline, writer: '' }
}
