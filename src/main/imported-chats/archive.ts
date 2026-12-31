import { open } from 'node:fs/promises'
import { basename, extname } from 'node:path'
import { IMPORTED_CHAT_LIMITS } from '../../shared/imported-chats/types'

export const ALLOWED_IMPORT_EXTENSIONS = new Set(['.json', '.jsonl', '.md', '.html', '.txt'])

const READ_CHUNK_BYTES = 8 * 1024
const TEXT_READ_CHUNK_BYTES = 64 * 1024

export type ArchiveReadLimits = {
  maxArchiveBytes?: number
  maxMemberBytes?: number
  maxArchiveUncompressedBytes?: number
  maxQueuedBytes?: number
  maxArchiveEntries?: number
  maxArchiveRawEntries?: number
}

export type ArchiveMemberCallback = (
  memberName: string,
  text: string
) => Promise<{ stop?: boolean } | void> | { stop?: boolean } | void

export function isAllowedImportExtension(fileName: string): boolean {
  return ALLOWED_IMPORT_EXTENSIONS.has(extname(fileName).toLowerCase())
}

export function validateArchiveMemberPath(name: string): string | null {
  if (!name || name.includes('\0')) {
    return 'Archive contains an empty or malformed entry name.'
  }
  if (name.includes('\\')) {
    return `Archive entry uses a disallowed backslash path: ${JSON.stringify(name)}`
  }
  if (name.startsWith('/') || /^[A-Za-z]:/.test(name)) {
    return `Archive entry uses a disallowed absolute path: ${JSON.stringify(name)}`
  }
  const segments = name.split('/')
  if (segments.some((segment) => segment === '..')) {
    return `Archive entry escapes the archive root: ${JSON.stringify(name)}`
  }
  return null
}

function shouldIgnoreMember(name: string): boolean {
  if (name.endsWith('/')) {
    return true
  }
  if (name.startsWith('__MACOSX/') || name.includes('/__MACOSX/')) {
    return true
  }
  const base = basename(name)
  if (base.startsWith('._')) {
    return true
  }
  return !isAllowedImportExtension(base)
}

function decodeChunksUtf8(chunks: readonly Uint8Array[], totalBytes: number): string {
  const combined = new Uint8Array(totalBytes)
  let offset = 0
  for (const chunk of chunks) {
    combined.set(chunk, offset)
    offset += chunk.byteLength
  }
  return new TextDecoder('utf-8').decode(combined)
}

function fileSizeLimitError(label: string, maxBytes: number): Error {
  return new Error(
    `${label} exceeds the ${Math.max(1, Math.round(maxBytes / (1024 * 1024)))} MB size limit.`
  )
}

export async function readBoundedTextFile(
  filePath: string,
  maxBytes = IMPORTED_CHAT_LIMITS.maxMemberBytes
): Promise<string> {
  const handle = await open(filePath, 'r')
  const chunks: Uint8Array[] = []
  let totalBytes = 0
  try {
    const info = await handle.stat()
    if (!info.isFile()) {
      throw new Error('Selected path is not a regular file.')
    }
    if (info.size > maxBytes) {
      throw fileSizeLimitError('File', maxBytes)
    }
    const buffer = Buffer.allocUnsafe(TEXT_READ_CHUNK_BYTES)
    while (true) {
      const { bytesRead } = await handle.read(buffer, 0, buffer.length, null)
      if (bytesRead === 0) {
        break
      }
      totalBytes += bytesRead
      if (totalBytes > maxBytes) {
        throw fileSizeLimitError('File', maxBytes)
      }
      const copy = new Uint8Array(bytesRead)
      copy.set(buffer.subarray(0, bytesRead))
      chunks.push(copy)
    }
  } finally {
    await handle.close()
  }
  return decodeChunksUtf8(chunks, totalBytes)
}

type ActiveMemberState = { chunks: Uint8Array[]; bytes: number }

export async function readZipArchiveMembers(
  archivePath: string,
  onMember: ArchiveMemberCallback,
  limits: ArchiveReadLimits = {}
): Promise<{ entryCount: number; inspectedCount: number }> {
  const maxArchiveBytes = limits.maxArchiveBytes ?? IMPORTED_CHAT_LIMITS.maxArchiveBytes
  const maxMemberBytes = limits.maxMemberBytes ?? IMPORTED_CHAT_LIMITS.maxMemberBytes
  const maxArchiveUncompressedBytes =
    limits.maxArchiveUncompressedBytes ?? IMPORTED_CHAT_LIMITS.maxArchiveUncompressedBytes
  const maxQueuedBytes =
    limits.maxQueuedBytes ??
    Math.min(
      maxArchiveUncompressedBytes,
      Math.max(maxMemberBytes, IMPORTED_CHAT_LIMITS.maxArchiveQueuedBytes)
    )
  const maxArchiveEntries = limits.maxArchiveEntries ?? IMPORTED_CHAT_LIMITS.maxArchiveEntries
  const maxArchiveRawEntries =
    limits.maxArchiveRawEntries ?? IMPORTED_CHAT_LIMITS.maxArchiveRawEntries

  const handle = await open(archivePath, 'r')
  let entryCount = 0
  let inspectedCount = 0
  let totalUncompressedBytes = 0
  let queuedBytes = 0
  let failure: string | null = null
  const activeMembers = new Set<ActiveMemberState>()
  const completed: { name: string; chunks: Uint8Array[]; bytes: number }[] = []

  const fail = (message: string): void => {
    if (failure) {
      return
    }
    failure = message
    for (const member of activeMembers) {
      member.chunks.length = 0
    }
    activeMembers.clear()
    completed.length = 0
    queuedBytes = 0
  }

  try {
    const info = await handle.stat()
    if (!info.isFile()) {
      throw new Error('Selected archive is not a regular file.')
    }
    if (info.size > maxArchiveBytes) {
      throw fileSizeLimitError('Archive', maxArchiveBytes)
    }

    const { Unzip, UnzipInflate } = await import('fflate')
    const unzip = new Unzip((file) => {
      if (failure) {
        return
      }
      entryCount++
      if (entryCount > maxArchiveRawEntries) {
        fail(`Archive exceeds the ${maxArchiveRawEntries}-entry limit.`)
        return
      }
      const pathError = validateArchiveMemberPath(file.name)
      if (pathError) {
        fail(pathError)
        return
      }
      if (shouldIgnoreMember(file.name)) {
        return
      }
      inspectedCount++
      if (inspectedCount > maxArchiveEntries) {
        fail(`Archive exceeds the ${maxArchiveEntries}-entry limit.`)
        return
      }
      if (typeof file.originalSize === 'number') {
        if (file.originalSize > maxMemberBytes) {
          fail(`Archive entry ${JSON.stringify(file.name)} exceeds the uncompressed size limit.`)
          return
        }
        if (totalUncompressedBytes + file.originalSize > maxArchiveUncompressedBytes) {
          fail('Archive exceeds the total uncompressed size limit.')
          return
        }
      }
      const state: ActiveMemberState = { chunks: [], bytes: 0 }
      activeMembers.add(state)
      file.ondata = (error, data, final) => {
        if (failure) {
          return
        }
        if (error) {
          fail(`Could not decompress ${JSON.stringify(file.name)}: ${error.message}`)
          return
        }
        if (data.byteLength > 0) {
          state.bytes += data.byteLength
          totalUncompressedBytes += data.byteLength
          if (state.bytes > maxMemberBytes) {
            fail(`Archive entry ${JSON.stringify(file.name)} exceeds the uncompressed size limit.`)
            return
          }
          if (totalUncompressedBytes > maxArchiveUncompressedBytes) {
            fail('Archive exceeds the total uncompressed size limit.')
            return
          }
          const copy = new Uint8Array(data.byteLength)
          copy.set(data)
          state.chunks.push(copy)
        }
        if (final) {
          activeMembers.delete(state)
          queuedBytes += state.bytes
          if (queuedBytes > maxQueuedBytes) {
            state.chunks.length = 0
            fail('Archive buffered too much uncompressed data in a single chunk.')
            return
          }
          completed.push({ name: file.name, chunks: state.chunks, bytes: state.bytes })
        }
      }
      file.start()
    })
    unzip.register(UnzipInflate)

    const flushCompleted = async (): Promise<boolean> => {
      if (failure) {
        throw new Error(failure)
      }
      const batch = completed.splice(0)
      queuedBytes = 0
      for (const member of batch) {
        const text = decodeChunksUtf8(member.chunks, member.bytes)
        member.chunks.length = 0
        const outcome = await onMember(member.name, text)
        if (outcome?.stop) {
          return true
        }
      }
      return false
    }

    const pushSlice = (data: Uint8Array, final: boolean): void => {
      try {
        unzip.push(data, final)
      } catch (error) {
        fail(error instanceof Error ? error.message : String(error))
      }
    }

    const buffer = Buffer.allocUnsafe(READ_CHUNK_BYTES)
    let totalRead = 0
    let stopped = false
    while (!stopped && !failure) {
      const { bytesRead } = await handle.read(buffer, 0, buffer.length, null)
      if (bytesRead === 0) {
        break
      }
      totalRead += bytesRead
      if (totalRead > maxArchiveBytes) {
        throw fileSizeLimitError('Archive', maxArchiveBytes)
      }
      // fflate retains a subarray of the pushed chunk across calls when a header spans chunks.
      const slice = new Uint8Array(bytesRead)
      slice.set(buffer.subarray(0, bytesRead))
      pushSlice(slice, false)
      if (failure) {
        break
      }
      stopped = await flushCompleted()
    }
    if (!stopped && !failure) {
      pushSlice(new Uint8Array(0), true)
      if (!failure && activeMembers.size > 0) {
        fail('Archive ended unexpectedly while reading an entry.')
      }
      if (!failure) {
        await flushCompleted()
      }
    }
  } finally {
    activeMembers.clear()
    completed.length = 0
    await handle.close()
  }

  if (failure) {
    throw new Error(failure)
  }
  return { entryCount, inspectedCount }
}
