import { BrowserWindow } from 'electron'
import { basename } from 'node:path'
import {
  IMPORTED_CHAT_LIMITS,
  isImportedChatSourceOption,
  type DeleteImportedChatResult,
  type ImportChatsResult,
  type ImportedChatDetail,
  type ImportedChatSourceOption,
  type ImportedChatSummary
} from '../../shared/imported-chats/types'
import { showSingleFlightOpenDialog } from '../ipc/dialogs/single-flight-open-dialog'
import type { IpcHandleRegistrar } from '../ipc/lazy-ipc-handle-group'
import { createImportedChatsStore, type ImportedChatsStore } from './store'

const IMPORT_DIALOG_FILTERS = [
  {
    name: 'Chat Exports',
    extensions: ['zip', 'json', 'jsonl', 'md', 'html', 'txt']
  }
]

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function readSourceOption(raw: unknown): ImportedChatSourceOption {
  if (isRecord(raw) && isImportedChatSourceOption(raw.source)) {
    return raw.source
  }
  return 'auto'
}

function canceledResult(): ImportChatsResult {
  return {
    canceled: true,
    imported: [],
    importedCount: 0,
    duplicateCount: 0,
    skippedCount: 0,
    truncatedCount: 0,
    errors: []
  }
}

export function registerImportedChatsHandlers(
  ipc: IpcHandleRegistrar,
  store: ImportedChatsStore = createImportedChatsStore()
): void {
  ipc.handle(
    'aiVault:pickAndImportChats',
    async (event, rawArgs?: unknown): Promise<ImportChatsResult> => {
      const source = readSourceOption(rawArgs)
      const parent = BrowserWindow.fromWebContents(event.sender)
      const picked = await showSingleFlightOpenDialog(
        {
          properties: ['openFile', 'multiSelections'],
          filters: IMPORT_DIALOG_FILTERS
        },
        parent
      )
      if (picked.canceled || picked.filePaths.length === 0) {
        return canceledResult()
      }
      return store.importFiles(picked.filePaths, { source })
    }
  )

  ipc.handle(
    'aiVault:importChatsFromText',
    async (_event, rawArgs?: unknown): Promise<ImportChatsResult> => {
      const record = isRecord(rawArgs) ? rawArgs : {}
      const text = typeof record.text === 'string' ? record.text : ''
      if (Buffer.byteLength(text, 'utf8') > IMPORTED_CHAT_LIMITS.maxPasteBytes) {
        return {
          imported: [],
          importedCount: 0,
          duplicateCount: 0,
          skippedCount: 0,
          truncatedCount: 0,
          errors: [
            `Pasted text exceeds the ${Math.round(IMPORTED_CHAT_LIMITS.maxPasteBytes / (1024 * 1024))} MB limit.`
          ]
        }
      }
      // Keep only a basename hint for extension/title detection; never treat as a filesystem path.
      const fileName =
        typeof record.fileName === 'string' && record.fileName.trim()
          ? basename(record.fileName.trim())
          : undefined
      return store.importText({ text, source: readSourceOption(record), fileName })
    }
  )

  ipc.handle(
    'aiVault:listImportedChats',
    async (_event, rawArgs?: unknown): Promise<ImportedChatSummary[]> => {
      const query =
        isRecord(rawArgs) && typeof rawArgs.query === 'string'
          ? rawArgs.query.slice(0, IMPORTED_CHAT_LIMITS.maxQueryChars)
          : ''
      return store.list({ query })
    }
  )

  ipc.handle(
    'aiVault:readImportedChat',
    async (_event, rawArgs?: unknown): Promise<ImportedChatDetail | null> => {
      const id = isRecord(rawArgs) && typeof rawArgs.id === 'string' ? rawArgs.id : ''
      return id ? store.read(id) : null
    }
  )

  ipc.handle(
    'aiVault:deleteImportedChat',
    async (_event, rawArgs?: unknown): Promise<DeleteImportedChatResult> => {
      const id = isRecord(rawArgs) && typeof rawArgs.id === 'string' ? rawArgs.id : ''
      return id ? store.remove(id) : { deleted: false }
    }
  )
}
