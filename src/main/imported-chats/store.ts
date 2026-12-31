import { rm } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import {
  clipMarkdownForCapturedText,
  IMPORTED_CHAT_LIMITS,
  parseImportedChats,
  type DeleteImportedChatResult,
  type ImportChatsFromTextArgs,
  type ImportChatsResult,
  type ImportedChatDetail,
  type ImportedChatSourceOption,
  type ImportedChatSummary,
  type ListImportedChatsArgs
} from '../../shared/imported-chats'
import { getProfileUserDataPath } from '../ceruden-profiles/profile-storage-paths'
import type { ArchiveReadLimits } from './archive'
import {
  createIngestBatchState,
  ingestParsedChats,
  ingestSingleFile,
  parseLimitForBatch,
  pushBoundedError,
  recordParsedTruncation,
  toImportChatsResult
} from './ingest'
import {
  ensureImportedChatsRoot,
  readImportedChatsManifest,
  readRegularTextNoFollow,
  resolveVerifiedChatPath,
  writeImportedChatsManifestAtomic
} from './manifest'

export type ImportedChatsStoreOptions = {
  rootDir?: string | (() => string)
  archiveLimits?: ArchiveReadLimits
  maxConversations?: number
  maxChatBytes?: number
  maxPasteBytes?: number
}

function emptyErrorResult(message: string): ImportChatsResult {
  return {
    imported: [],
    importedCount: 0,
    duplicateCount: 0,
    skippedCount: 0,
    truncatedCount: 0,
    errors: [message]
  }
}

export function createImportedChatsStore(options: ImportedChatsStoreOptions = {}) {
  const getRoot = (): string => {
    if (typeof options.rootDir === 'function') {
      return resolve(options.rootDir())
    }
    if (typeof options.rootDir === 'string') {
      return resolve(options.rootDir)
    }
    return resolve(join(getProfileUserDataPath(), 'imported-chats'))
  }
  const limits = {
    archiveLimits: options.archiveLimits,
    maxConversations: options.maxConversations ?? IMPORTED_CHAT_LIMITS.maxConversations,
    maxChatBytes: options.maxChatBytes ?? IMPORTED_CHAT_LIMITS.maxChatBytes
  }
  const maxPasteBytes = options.maxPasteBytes ?? IMPORTED_CHAT_LIMITS.maxPasteBytes

  let mutationTail: Promise<unknown> = Promise.resolve()
  const runSerialized = <T>(task: () => Promise<T>): Promise<T> => {
    const next = mutationTail.then(task, task)
    mutationTail = next.catch(() => {})
    return next
  }

  return {
    getRootPath: getRoot,

    importFiles(
      filePaths: readonly string[],
      importOptions: { source?: ImportedChatSourceOption } = {}
    ): Promise<ImportChatsResult> {
      return runSerialized(async () => {
        const rootDir = await ensureImportedChatsRoot(getRoot())
        const manifest = await readImportedChatsManifest(rootDir)
        const existingHashes = new Set(manifest.chats.map((entry) => entry.contentHash))
        const state = createIngestBatchState()
        const source = importOptions.source ?? 'auto'

        try {
          for (const filePath of filePaths) {
            if (state.processedCount >= limits.maxConversations) {
              state.truncatedCount++
              break
            }
            await ingestSingleFile(
              filePath,
              source,
              rootDir,
              manifest,
              existingHashes,
              state,
              limits
            )
          }
        } catch (error) {
          pushBoundedError(state.errors, error instanceof Error ? error.message : String(error))
        }
        if (state.imported.length > 0) {
          await writeImportedChatsManifestAtomic(rootDir, manifest.chats, {
            backupCorrupt: manifest.corrupt
          })
        }
        return toImportChatsResult(state)
      })
    },

    importText(args: ImportChatsFromTextArgs): Promise<ImportChatsResult> {
      return runSerialized(async () => {
        if (typeof args.text !== 'string' || !args.text.trim()) {
          return emptyErrorResult('Paste some chat text before importing.')
        }
        if (Buffer.byteLength(args.text, 'utf8') > maxPasteBytes) {
          return emptyErrorResult(
            `Pasted text exceeds the ${Math.max(1, Math.round(maxPasteBytes / (1024 * 1024)))} MB limit.`
          )
        }
        const rootDir = await ensureImportedChatsRoot(getRoot())
        const manifest = await readImportedChatsManifest(rootDir)
        const existingHashes = new Set(manifest.chats.map((entry) => entry.contentHash))
        const state = createIngestBatchState()
        const parsed = parseImportedChats(args.text, {
          fileName: args.fileName,
          source: args.source ?? 'auto',
          maxConversations: parseLimitForBatch(
            limits.maxConversations,
            state.processedCount,
            existingHashes.size
          )
        })
        for (const err of parsed.errors) {
          pushBoundedError(state.errors, err)
        }
        const beforeTruncated = state.truncatedCount
        try {
          await ingestParsedChats(rootDir, manifest, existingHashes, parsed.chats, state, limits)
          recordParsedTruncation(state, parsed.truncated, beforeTruncated)
        } catch (error) {
          pushBoundedError(state.errors, error instanceof Error ? error.message : String(error))
        }
        if (state.imported.length > 0) {
          await writeImportedChatsManifestAtomic(rootDir, manifest.chats, {
            backupCorrupt: manifest.corrupt
          })
        }
        return toImportChatsResult(state)
      })
    },

    async list(args: ListImportedChatsArgs = {}): Promise<ImportedChatSummary[]> {
      const manifest = await readImportedChatsManifest(getRoot())
      const query =
        typeof args.query === 'string'
          ? args.query.slice(0, IMPORTED_CHAT_LIMITS.maxQueryChars).trim().toLowerCase()
          : ''
      const filtered = query
        ? manifest.chats.filter((entry) =>
            [
              entry.title,
              entry.sourceLabel,
              entry.model ?? '',
              entry.preview,
              entry.lastPrompt ?? '',
              entry.lastAssistantMessage ?? ''
            ]
              .join('\n')
              .toLowerCase()
              .includes(query)
          )
        : manifest.chats
      return [...filtered].sort((a, b) => b.updatedAt - a.updatedAt || b.importedAt - a.importedAt)
    },

    async read(id: string): Promise<ImportedChatDetail | null> {
      const rootDir = getRoot()
      const filePath = await resolveVerifiedChatPath(rootDir, id)
      if (!filePath) {
        return null
      }
      const manifest = await readImportedChatsManifest(rootDir)
      const summary = manifest.chats.find((entry) => entry.id === id)
      if (!summary) {
        return null
      }
      const markdown = await readRegularTextNoFollow(filePath)
      if (markdown === null) {
        return null
      }
      return {
        summary: { ...summary, transcriptPath: filePath },
        markdown,
        capturedText: clipMarkdownForCapturedText(markdown)
      }
    },

    remove(id: string): Promise<DeleteImportedChatResult> {
      return runSerialized(async () => {
        const rootDir = getRoot()
        const filePath = await resolveVerifiedChatPath(rootDir, id)
        if (!filePath) {
          return { deleted: false }
        }
        const manifest = await readImportedChatsManifest(rootDir)
        const nextChats = manifest.chats.filter((entry) => entry.id !== id)
        if (nextChats.length === manifest.chats.length) {
          return { deleted: false }
        }
        await ensureImportedChatsRoot(rootDir)
        await writeImportedChatsManifestAtomic(rootDir, nextChats)
        await rm(filePath, { force: true }).catch(() => {})
        return { deleted: true }
      })
    }
  }
}

export type ImportedChatsStore = ReturnType<typeof createImportedChatsStore>
