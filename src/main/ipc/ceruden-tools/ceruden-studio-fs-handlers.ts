// Clean-room MIT IPC handlers for Ceruden Studio design-rules persistence, and Canvas-to-Vite scaffolding with canonical workspace containment.
import { randomBytes } from 'node:crypto'
import { lstat, mkdir, realpath, rename, rm, stat, writeFile } from 'node:fs/promises'
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import type { IpcHandleRegistrar } from '../lazy-ipc-handle-group'

export type WorkspacePathAuthorizer = (workspacePath: string) => Promise<string>

const MAX_RULES_BYTES = 512 * 1024
const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value)

export function isStrictlyWithin(candidate: string, root: string): boolean {
  const rel = relative(root, candidate)
  return rel.length > 0 && !rel.startsWith('..') && !isAbsolute(rel)
}

const isWithinOrEqual = (candidate: string, root: string): boolean =>
  candidate === root || isStrictlyWithin(candidate, root)

/** Validates an absolute directory path via `authorizeWorkspacePath` and canonical `realpath`. */
export async function resolveValidatedWorkspaceDir(
  rawPath: string,
  authorizeWorkspacePath: WorkspacePathAuthorizer
): Promise<string> {
  const trimmed = rawPath.trim()
  if (trimmed.length === 0 || trimmed.includes('\0') || !isAbsolute(trimmed)) {
    throw new Error('Workspace path must be a non-empty absolute directory path.')
  }
  const authorized = await authorizeWorkspacePath(trimmed)
  let canonicalDir: string
  let info: Awaited<ReturnType<typeof stat>>
  try {
    canonicalDir = await realpath(authorized)
    info = await stat(canonicalDir)
  } catch {
    throw new Error('Workspace directory does not exist.')
  }
  if (!info.isDirectory()) {
    throw new Error('Workspace path must point to an existing directory.')
  }
  return canonicalDir
}

export async function assertAncestorsContained(
  canonicalRoot: string,
  targetPath: string
): Promise<void> {
  const parts = relative(canonicalRoot, targetPath).split(sep).filter(Boolean)
  let cursor = canonicalRoot
  for (const part of parts.slice(0, -1)) {
    cursor = join(cursor, part)
    const entry = await lstat(cursor).catch(() => null)
    if (!entry) {
      break
    }
    if (entry.isSymbolicLink()) {
      if (!isWithinOrEqual(await realpath(cursor), canonicalRoot)) {
        throw new Error('Access denied: symlink escapes authorized workspace.')
      }
    } else if (!entry.isDirectory()) {
      throw new Error('Target ancestor path is not a directory.')
    }
  }
}

export async function resolveContainedFile(
  canonicalRoot: string,
  rawFilePath: string,
  mustExist: boolean
): Promise<string> {
  const trimmed = rawFilePath.trim()
  if (trimmed.length === 0 || trimmed.includes('\0')) {
    throw new Error('File path must be a non-empty string without null bytes.')
  }
  const candidate = isAbsolute(trimmed) ? resolve(trimmed) : resolve(canonicalRoot, trimmed)
  if (!isStrictlyWithin(candidate, canonicalRoot)) {
    throw new Error('Access denied: file path escapes authorized workspace.')
  }
  await assertAncestorsContained(canonicalRoot, candidate)
  const existing = await lstat(candidate).catch(() => null)
  if (existing) {
    if (existing.isSymbolicLink() || !existing.isFile()) {
      throw new Error('Refusing to read or modify symlink or non-regular file.')
    }
    const realTarget = await realpath(candidate)
    if (!isStrictlyWithin(realTarget, canonicalRoot)) {
      throw new Error('Access denied: resolved file escapes authorized workspace.')
    }
    return realTarget
  }
  if (mustExist) {
    throw new Error('Target file does not exist in workspace.')
  }
  return candidate
}

export async function atomicWriteContainedFile(
  canonicalRoot: string,
  targetPath: string,
  content: string
): Promise<void> {
  const parent = dirname(targetPath)
  await assertAncestorsContained(canonicalRoot, targetPath)
  await mkdir(parent, { recursive: true })
  if (!isWithinOrEqual(await realpath(parent), canonicalRoot)) {
    throw new Error('Access denied: target parent resolves outside authorized workspace.')
  }
  const existing = await lstat(targetPath).catch(() => null)
  if (existing && (existing.isSymbolicLink() || !existing.isFile())) {
    throw new Error('Refusing to overwrite symlink or non-regular file.')
  }
  const tmpPath = `${targetPath}.${process.pid}.${randomBytes(6).toString('hex')}.tmp`
  try {
    await writeFile(tmpPath, content, { encoding: 'utf8', flag: 'wx' })
    await rename(tmpPath, targetPath)
  } finally {
    await rm(tmpPath, { force: true }).catch(() => {})
  }
}

export function registerCerudenStudioFsHandlers(
  ipc: IpcHandleRegistrar,
  authorizeWorkspacePath: WorkspacePathAuthorizer
): void {
  ipc.handle('ceruden-tools:studio:saveDesignRules', async (_event, rawArgs?: unknown) => {
    if (
      !isRecord(rawArgs) ||
      typeof rawArgs.workspacePath !== 'string' ||
      typeof rawArgs.rulesMarkdown !== 'string'
    ) {
      throw new Error('saveDesignRules requires workspacePath and rulesMarkdown strings.')
    }
    const bytesWritten = Buffer.byteLength(rawArgs.rulesMarkdown, 'utf8')
    if (bytesWritten > MAX_RULES_BYTES) {
      throw new Error('Design rules markdown exceeds 512 KiB limit.')
    }
    const workspace = await resolveValidatedWorkspaceDir(
      rawArgs.workspacePath,
      authorizeWorkspacePath
    )
    const rulesPath = await resolveContainedFile(
      workspace,
      join('.ceruden', 'design-rules.md'),
      false
    )
    await atomicWriteContainedFile(workspace, rulesPath, rawArgs.rulesMarkdown)
    return { path: rulesPath, bytesWritten }
  })
}
