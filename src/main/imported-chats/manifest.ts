import { randomBytes } from 'node:crypto'
import { chmod, constants, lstat, mkdir, open, realpath, rename, rm } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { writeAll } from '../../shared/archives/archive-file-write'
import { isPathInsideOrEqual } from '../../shared/file-access/cross-platform-path'
import {
  isImportedChatSource,
  isValidTimestampMs,
  type ImportedChatSummary
} from '../../shared/imported-chats'

const MANIFEST_FILE = 'manifest.json'
const MANIFEST_VERSION = 1
const SAFE_ID_RE = /^[a-z0-9][a-z0-9_-]{0,127}$/i
const DIR_MODE = 0o700
const FILE_MODE = 0o600
const OPEN_READ_NOFOLLOW =
  constants.O_RDONLY | (typeof constants.O_NOFOLLOW === 'number' ? constants.O_NOFOLLOW : 0)

export type ImportedChatsManifest = {
  version: number
  chats: ImportedChatSummary[]
  corrupt?: boolean
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

export function isEnoent(error: unknown): boolean {
  return isRecord(error) && error.code === 'ENOENT'
}

function isSymlinkOpenError(error: unknown): boolean {
  return isRecord(error) && (error.code === 'ELOOP' || error.code === 'EMLINK')
}

function isValidSummary(value: unknown): value is ImportedChatSummary {
  return (
    isRecord(value) &&
    typeof value.id === 'string' &&
    SAFE_ID_RE.test(value.id) &&
    isImportedChatSource(value.source) &&
    typeof value.sourceLabel === 'string' &&
    typeof value.title === 'string' &&
    isValidTimestampMs(value.createdAt) &&
    isValidTimestampMs(value.updatedAt) &&
    isValidTimestampMs(value.importedAt) &&
    typeof value.messageCount === 'number' &&
    Number.isFinite(value.messageCount) &&
    typeof value.turnCount === 'number' &&
    Number.isFinite(value.turnCount) &&
    typeof value.preview === 'string' &&
    (value.lastPrompt === null || typeof value.lastPrompt === 'string') &&
    (value.lastAssistantMessage === null || typeof value.lastAssistantMessage === 'string') &&
    typeof value.contentHash === 'string'
  )
}

export async function ensureImportedChatsRoot(rootDir: string): Promise<string> {
  const resolved = resolve(rootDir)
  await mkdir(resolved, { recursive: true, mode: DIR_MODE })
  if (process.platform !== 'win32') {
    await chmod(resolved, DIR_MODE).catch(() => {})
  }
  return resolved
}

export async function writeFileExclusivePrivate(filePath: string, content: string): Promise<void> {
  const bytes = Buffer.from(content, 'utf8')
  const handle = await open(filePath, 'wx', FILE_MODE)
  try {
    await writeAll(handle, bytes)
    if (process.platform !== 'win32') {
      await handle.chmod(FILE_MODE).catch(() => {})
    }
  } finally {
    await handle.close()
  }
}

export async function readRegularTextNoFollow(filePath: string): Promise<string | null> {
  let handle: Awaited<ReturnType<typeof open>>
  try {
    handle = await open(filePath, OPEN_READ_NOFOLLOW)
  } catch (error) {
    if (isEnoent(error) || isSymlinkOpenError(error)) {
      return null
    }
    throw error
  }
  try {
    const info = await handle.stat()
    if (!info.isFile()) {
      return null
    }
    return await handle.readFile('utf8')
  } finally {
    await handle.close()
  }
}

export async function resolveVerifiedChatPath(rootDir: string, id: string): Promise<string | null> {
  if (typeof id !== 'string' || !SAFE_ID_RE.test(id)) {
    return null
  }
  const resolvedRoot = resolve(rootDir)
  const candidate = resolve(resolvedRoot, `${id}.md`)
  if (!isPathInsideOrEqual(resolvedRoot, candidate) || candidate === resolvedRoot) {
    return null
  }
  try {
    const entryStat = await lstat(candidate)
    if (entryStat.isSymbolicLink() || !entryStat.isFile()) {
      return null
    }
    const [realRoot, realCandidate] = await Promise.all([
      realpath(resolvedRoot),
      realpath(candidate)
    ])
    if (!isPathInsideOrEqual(realRoot, realCandidate) || realCandidate === realRoot) {
      return null
    }
  } catch (error) {
    return isEnoent(error) ? candidate : null
  }
  return candidate
}

async function backupCorruptManifest(rootDir: string): Promise<string | null> {
  const manifestPath = join(rootDir, MANIFEST_FILE)
  try {
    const info = await lstat(manifestPath)
    if (info.isSymbolicLink() || !info.isFile()) {
      return null
    }
    const stamp = new Date().toISOString().replace(/[:.]/g, '-')
    const backupPath = join(
      rootDir,
      `${MANIFEST_FILE}.${stamp}-${randomBytes(3).toString('hex')}.corrupt`
    )
    await rename(manifestPath, backupPath)
    return backupPath
  } catch (error) {
    if (!isEnoent(error)) {
      console.warn('[imported-chats] Could not back up corrupt manifest:', error)
    }
    return null
  }
}

export async function readImportedChatsManifest(rootDir: string): Promise<ImportedChatsManifest> {
  const manifestPath = join(rootDir, MANIFEST_FILE)
  let raw: string | null
  try {
    raw = await readRegularTextNoFollow(manifestPath)
  } catch (error) {
    console.warn('[imported-chats] Could not read manifest, starting fresh:', error)
    return { version: MANIFEST_VERSION, chats: [] }
  }
  if (raw === null) {
    return { version: MANIFEST_VERSION, chats: [] }
  }
  try {
    const parsed: unknown = JSON.parse(raw)
    if (!isRecord(parsed) || !Array.isArray(parsed.chats)) {
      console.warn('[imported-chats] Manifest has unexpected shape; will back up before rewrite.')
      return { version: MANIFEST_VERSION, chats: [], corrupt: true }
    }
    const chats = parsed.chats.filter(isValidSummary).map((entry) => ({
      ...entry,
      transcriptPath: join(rootDir, `${entry.id}.md`)
    }))
    return { version: MANIFEST_VERSION, chats }
  } catch (error) {
    console.warn('[imported-chats] Could not parse manifest; will back up before rewrite:', error)
    return { version: MANIFEST_VERSION, chats: [], corrupt: true }
  }
}

export async function writeImportedChatsManifestAtomic(
  rootDir: string,
  chats: readonly ImportedChatSummary[],
  options: { backupCorrupt?: boolean } = {}
): Promise<void> {
  const manifestPath = join(rootDir, MANIFEST_FILE)
  const tempPath = join(rootDir, `.${MANIFEST_FILE}.${randomBytes(6).toString('hex')}.tmp`)
  const serialized = `${JSON.stringify({ version: MANIFEST_VERSION, chats }, null, 2)}\n`
  try {
    await writeFileExclusivePrivate(tempPath, serialized)
    if (options.backupCorrupt) {
      await backupCorruptManifest(rootDir)
    }
    await rename(tempPath, manifestPath)
  } catch (error) {
    await rm(tempPath, { force: true }).catch(() => {})
    throw error
  }
}
