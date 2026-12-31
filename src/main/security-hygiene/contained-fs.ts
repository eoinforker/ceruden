// Adapted from can1357/oh-my-pi (MIT, see resources/licenses/oh-my-pi/LICENSE)
// and Ceruden design, hygiene, and open-weight runner modules.

import * as crypto from 'node:crypto'
import type { Stats } from 'node:fs'
import * as fs from 'node:fs/promises'
import * as path from 'node:path'
import { PRIVATE_DIR_MODE, PRIVATE_FILE_MODE, SARIF_FILENAME_SLUG_RE } from './contracts'
import { isPathWithin, resolveCanonical, toPosixRelative } from './scrub-and-guards'

export async function readContainedFileText(
  filePath: string,
  allowedRoot: string,
  maxBytes: number,
  cachedCanonicalRoot?: string
): Promise<{ text: string; realPath: string } | null> {
  const resolvedRoot = path.resolve(allowedRoot)
  const canonicalRoot = cachedCanonicalRoot ?? (await resolveCanonical(resolvedRoot))
  const resolved = path.resolve(filePath)
  if (!isPathWithin(resolved, resolvedRoot) && !isPathWithin(resolved, canonicalRoot)) {
    return null
  }
  let stat: Stats
  try {
    stat = await fs.lstat(resolved)
  } catch {
    return null
  }
  if (stat.isSymbolicLink() || !stat.isFile() || stat.size > maxBytes) {
    return null
  }
  let realPath: string
  try {
    realPath = await fs.realpath(resolved)
  } catch {
    return null
  }
  if (!isPathWithin(realPath, canonicalRoot)) {
    return null
  }
  try {
    const buf = await fs.readFile(realPath)
    if (buf.byteLength > maxBytes) {
      return null
    }
    return { text: buf.toString('utf8'), realPath }
  } catch {
    return null
  }
}

const fileWriteQueues = new Map<string, Promise<void>>()
let atomicWriteCounter = 0

export async function serializedFileOp<T>(filePath: string, op: () => Promise<T>): Promise<T> {
  const key = path.resolve(filePath)
  const prev = fileWriteQueues.get(key) ?? Promise.resolve()
  const { promise: gate, resolve: release } = Promise.withResolvers<void>()
  const next = prev.then(() => gate)
  fileWriteQueues.set(key, next)
  await prev
  try {
    return await op()
  } finally {
    release()
    if (fileWriteQueues.get(key) === next) {
      fileWriteQueues.delete(key)
    }
  }
}

export async function ensurePrivateDirectoryContained(
  dirPath: string,
  workspaceRoot: string
): Promise<void> {
  const canonicalWorkspace = await resolveCanonical(workspaceRoot)
  const resolvedDir = path.resolve(dirPath)
  const resolvedWorkspace = path.resolve(workspaceRoot)
  if (
    !isPathWithin(resolvedDir, resolvedWorkspace) &&
    !isPathWithin(resolvedDir, canonicalWorkspace)
  ) {
    throw new Error('Target security directory resolves outside workspace')
  }
  // Check each existing ancestor segment beneath workspaceRoot for escaping symlinks.
  const rel = path.relative(resolvedWorkspace, resolvedDir)
  const segments = rel.split(path.sep).filter(Boolean)
  let cursor = resolvedWorkspace
  for (const segment of segments) {
    cursor = path.join(cursor, segment)
    try {
      const stat = await fs.lstat(cursor)
      if (stat.isSymbolicLink()) {
        const realCursor = await fs.realpath(cursor)
        if (!isPathWithin(realCursor, canonicalWorkspace)) {
          throw new Error('Security directory symlink resolves outside workspace')
        }
      } else if (!stat.isDirectory()) {
        throw new Error(`Expected directory at "${toPosixRelative(resolvedWorkspace, cursor)}"`)
      }
    } catch (error) {
      if (error instanceof Error && 'code' in error && error.code === 'ENOENT') {
        break
      }
      throw error
    }
  }

  await fs.mkdir(resolvedDir, { recursive: true, mode: PRIVATE_DIR_MODE })
  if (process.platform !== 'win32') {
    await fs.chmod(resolvedDir, PRIVATE_DIR_MODE)
  }
  const finalCanonicalWorkspace = await resolveCanonical(workspaceRoot)
  const realDir = await fs.realpath(resolvedDir)
  if (!isPathWithin(realDir, finalCanonicalWorkspace)) {
    throw new Error('Target security directory resolves outside workspace')
  }
}

export async function atomicWritePrivateText(filePath: string, content: string): Promise<void> {
  const existing = await fs.lstat(filePath).catch(() => null)
  if (existing && (existing.isSymbolicLink() || !existing.isFile())) {
    throw new Error('Refusing to overwrite symlink or non-regular file')
  }
  const seq = ++atomicWriteCounter
  const rand = crypto.randomBytes(6).toString('hex')
  const tmpPath = `${filePath}.${process.pid}.${Date.now()}.${seq}.${rand}.tmp`
  try {
    await fs.writeFile(tmpPath, content, { encoding: 'utf8', mode: PRIVATE_FILE_MODE, flag: 'wx' })
    if (process.platform !== 'win32') {
      await fs.chmod(tmpPath, PRIVATE_FILE_MODE)
    }
    try {
      await fs.rename(tmpPath, filePath)
    } catch (error) {
      const code = error instanceof Error && 'code' in error ? String(error.code) : ''
      if (process.platform !== 'win32' || (code !== 'EEXIST' && code !== 'EPERM')) {
        throw error
      }
      await fs.rm(filePath, { force: true })
      await fs.rename(tmpPath, filePath)
    }
  } finally {
    await fs.rm(tmpPath, { force: true }).catch(() => {})
  }
}

export function sanitizeSarifFilename(filename: string | undefined): string {
  if (filename === undefined) {
    const stamp = Date.now().toString(36)
    const rand = crypto.randomBytes(3).toString('hex')
    return `scan-${stamp}-${rand}.sarif.json`
  }
  if (typeof filename !== 'string') {
    throw new Error('Invalid SARIF filename: expected string')
  }
  const trimmed = filename.trim()
  if (!trimmed || trimmed.includes('\0') || trimmed.includes('/') || trimmed.includes('\\')) {
    throw new Error('Invalid SARIF filename: path separators and null bytes are not allowed')
  }
  let stem = trimmed
  while (/(?:\.sarif|\.json)$/i.test(stem)) {
    stem = stem.replace(/(?:\.sarif|\.json)$/i, '')
  }
  if (!stem || stem.includes('..') || !SARIF_FILENAME_SLUG_RE.test(stem)) {
    throw new Error(`Invalid SARIF filename: slug must match ${SARIF_FILENAME_SLUG_RE.source}`)
  }
  return `${stem}.sarif.json`
}
