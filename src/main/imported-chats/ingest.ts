import { createHash, randomUUID } from 'node:crypto'
import { rm } from 'node:fs/promises'
import { basename, extname, join } from 'node:path'
import {
  buildImportedChatSummary,
  canonicalHashPayload,
  formatImportedChatMarkdown,
  IMPORTED_CHAT_LIMITS,
  parseImportedChats,
  type ImportChatsResult,
  type ImportedChat,
  type ImportedChatSourceOption,
  type ImportedChatSummary
} from '../../shared/imported-chats'
import {
  isAllowedImportExtension,
  readBoundedTextFile,
  readZipArchiveMembers,
  type ArchiveReadLimits
} from './archive'
import { type ImportedChatsManifest, writeFileExclusivePrivate } from './manifest'

const INVALID_JSON_MESSAGE = 'File is not valid JSON.'
const MAX_EXISTING_DEDUP_HEADROOM = 100_000

export type IngestBatchState = {
  imported: ImportedChatSummary[]
  duplicateCount: number
  skippedCount: number
  truncatedCount: number
  processedCount: number
  errors: string[]
}

export type IngestLimits = {
  archiveLimits?: ArchiveReadLimits
  maxConversations: number
  maxChatBytes: number
}

export function createIngestBatchState(): IngestBatchState {
  return {
    imported: [],
    duplicateCount: 0,
    skippedCount: 0,
    truncatedCount: 0,
    processedCount: 0,
    errors: []
  }
}

export function pushBoundedError(errors: string[], message: string): void {
  if (errors.length < IMPORTED_CHAT_LIMITS.maxReportedErrors) {
    errors.push(message)
  }
}

export function parseLimitForBatch(
  maxConversations: number,
  processedCount: number,
  existingCount: number
): number {
  const remaining = Math.max(0, maxConversations - processedCount)
  return remaining + Math.min(existingCount, MAX_EXISTING_DEDUP_HEADROOM) + 1
}

export function recordParsedTruncation(
  state: IngestBatchState,
  parsedTruncated: boolean,
  beforeTruncated: number
): void {
  if (parsedTruncated && state.truncatedCount === beforeTruncated) {
    state.truncatedCount++
  }
}

export function toImportChatsResult(state: IngestBatchState): ImportChatsResult {
  return {
    imported: state.imported,
    importedCount: state.imported.length,
    duplicateCount: state.duplicateCount,
    skippedCount: state.skippedCount,
    truncatedCount: state.truncatedCount,
    errors: state.errors
  }
}

export function computeSha256ContentHash(chat: ImportedChat): string {
  return createHash('sha256').update(canonicalHashPayload(chat), 'utf8').digest('hex')
}

export async function ingestParsedChats(
  rootDir: string,
  manifest: ImportedChatsManifest,
  existingHashes: Set<string>,
  chats: readonly ImportedChat[],
  state: IngestBatchState,
  limits: Pick<IngestLimits, 'maxConversations' | 'maxChatBytes'>
): Promise<boolean> {
  const now = Date.now()
  for (const chat of chats) {
    let writtenPath: string | null = null
    try {
      const contentHash = computeSha256ContentHash(chat)
      if (existingHashes.has(contentHash)) {
        state.duplicateCount++
        continue
      }
      if (state.processedCount >= limits.maxConversations) {
        state.truncatedCount++
        continue
      }
      state.processedCount++
      const markdown = formatImportedChatMarkdown({ ...chat, contentHash })
      if (Buffer.byteLength(markdown, 'utf8') > limits.maxChatBytes) {
        state.skippedCount++
        pushBoundedError(
          state.errors,
          `Skipped "${chat.title}": exceeds the ${Math.max(1, Math.round(limits.maxChatBytes / (1024 * 1024)))} MB chat limit.`
        )
        continue
      }
      const id = randomUUID()
      const transcriptPath = join(rootDir, `${id}.md`)
      await writeFileExclusivePrivate(transcriptPath, markdown)
      writtenPath = transcriptPath
      const summary = buildImportedChatSummary(chat, {
        id,
        contentHash,
        transcriptPath,
        importedAt: now
      })
      existingHashes.add(contentHash)
      manifest.chats.push(summary)
      state.imported.push(summary)
    } catch (error) {
      if (writtenPath) {
        await rm(writtenPath, { force: true }).catch(() => {})
      }
      state.skippedCount++
      const message = error instanceof Error ? error.message : String(error)
      const label = typeof chat.title === 'string' && chat.title ? chat.title : 'Untitled chat'
      pushBoundedError(state.errors, `Skipped "${label}": ${message}`)
    }
  }
  return state.processedCount >= limits.maxConversations
}

export async function ingestSingleFile(
  filePath: string,
  source: ImportedChatSourceOption,
  rootDir: string,
  manifest: ImportedChatsManifest,
  existingHashes: Set<string>,
  state: IngestBatchState,
  limits: IngestLimits
): Promise<void> {
  const name = basename(filePath)
  const ext = extname(name).toLowerCase()
  try {
    if (ext === '.zip') {
      let foundInZip = false
      const deferredErrors: string[] = []
      const zipErrorsBefore = state.errors.length
      const { entryCount, inspectedCount } = await readZipArchiveMembers(
        filePath,
        async (memberName, text) => {
          const parsed = parseImportedChats(text, {
            fileName: memberName,
            source,
            maxConversations: parseLimitForBatch(
              limits.maxConversations,
              state.processedCount,
              existingHashes.size
            )
          })
          if (parsed.chats.length > 0) {
            foundInZip = true
          }
          for (const err of parsed.errors) {
            if (parsed.chats.length === 0 && err !== INVALID_JSON_MESSAGE) {
              deferredErrors.push(`${memberName}: ${err}`)
            } else {
              pushBoundedError(state.errors, `${memberName}: ${err}`)
            }
          }
          const beforeTruncated = state.truncatedCount
          const reached = await ingestParsedChats(
            rootDir,
            manifest,
            existingHashes,
            parsed.chats,
            state,
            limits
          )
          recordParsedTruncation(state, parsed.truncated, beforeTruncated)
          return reached ? { stop: true } : undefined
        },
        limits.archiveLimits
      )
      if (entryCount === 0) {
        pushBoundedError(state.errors, `${name}: Archive is empty or not a valid ZIP file.`)
      } else if (inspectedCount === 0) {
        pushBoundedError(state.errors, `${name}: Archive contains no supported chat files.`)
      } else if (!foundInZip) {
        if (deferredErrors.length > 0) {
          for (const err of deferredErrors) {
            pushBoundedError(state.errors, err)
          }
        } else if (state.errors.length === zipErrorsBefore) {
          pushBoundedError(state.errors, `${name}: No readable chats found in archive.`)
        }
      }
      return
    }
    if (!isAllowedImportExtension(name)) {
      state.skippedCount++
      pushBoundedError(state.errors, `Unsupported file type: ${name}`)
      return
    }
    const text = await readBoundedTextFile(filePath, limits.archiveLimits?.maxMemberBytes)
    const parsed = parseImportedChats(text, {
      fileName: name,
      source,
      maxConversations: parseLimitForBatch(
        limits.maxConversations,
        state.processedCount,
        existingHashes.size
      )
    })
    for (const err of parsed.errors) {
      pushBoundedError(state.errors, `${name}: ${err}`)
    }
    const beforeTruncated = state.truncatedCount
    await ingestParsedChats(rootDir, manifest, existingHashes, parsed.chats, state, limits)
    recordParsedTruncation(state, parsed.truncated, beforeTruncated)
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    pushBoundedError(state.errors, `${name}: ${message}`)
  }
}
