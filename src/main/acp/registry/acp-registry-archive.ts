import { createHash } from 'node:crypto'
import { chmod, mkdir, open, realpath, rm, stat } from 'node:fs/promises'
import { isAbsolute, join, relative, resolve } from 'node:path'
import { runProcess } from '@ceruden/process-host'
import { writeAll } from '../../../shared/archives/archive-file-write'
import {
  getTarProgram,
  getZipExtractorCommand
} from '../../../shared/archives/zip-extractor-command'
import { normalizeAcpBinaryMemberPath } from '../../../shared/acp/acp-registry-catalog'

const MAX_ARCHIVE_BYTES = 200 * 1024 * 1024
const DOWNLOAD_TIMEOUT_MS = 120_000
const EXTRACT_TIMEOUT_MS = 120_000

export type SupportedArchiveExtension = '.tar.gz' | '.tgz' | '.tar.bz2' | '.zip'

export function archiveExtensionForUrl(archiveUrl: string): SupportedArchiveExtension | null {
  const { pathname } = new URL(archiveUrl)
  const lower = pathname.toLowerCase()
  if (lower.endsWith('.tar.gz')) {
    return '.tar.gz'
  }
  if (lower.endsWith('.tgz')) {
    return '.tgz'
  }
  if (lower.endsWith('.tar.bz2')) {
    return '.tar.bz2'
  }
  if (lower.endsWith('.zip')) {
    return '.zip'
  }
  return null
}

async function downloadArchiveToFile(
  archiveUrl: string,
  destination: string,
  expectedSha256: string | undefined,
  fetcher: (url: string, init?: RequestInit) => Promise<Response>,
  signal?: AbortSignal
): Promise<void> {
  const timeout = AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS)
  const combined = signal ? AbortSignal.any([signal, timeout]) : timeout
  const response = await fetcher(archiveUrl, { redirect: 'follow', signal: combined })
  if (!response.ok || !response.body) {
    await response.body?.cancel().catch(() => undefined)
    throw new Error(`Download failed with HTTP ${response.status}`)
  }

  const hash = createHash('sha256')
  const reader = response.body.getReader()
  const handle = await open(destination, 'w')
  let totalBytes = 0
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) {
        break
      }
      totalBytes += value.byteLength
      if (totalBytes > MAX_ARCHIVE_BYTES) {
        throw new Error('Archive exceeds the 200 MB safety limit')
      }
      hash.update(value)
      await writeAll(handle, value)
    }
  } finally {
    await handle.close().catch(() => undefined)
    await reader.cancel().catch(() => undefined)
  }

  if (expectedSha256) {
    const actual = hash.digest('hex').toLowerCase()
    if (actual !== expectedSha256.toLowerCase()) {
      await rm(destination, { force: true }).catch(() => undefined)
      throw new Error('Archive SHA-256 verification failed')
    }
  }
}

async function extractArchiveSafely(
  archivePath: string,
  ext: SupportedArchiveExtension,
  extractDir: string,
  signal?: AbortSignal
): Promise<void> {
  await mkdir(extractDir, { recursive: true })
  const command =
    ext === '.zip'
      ? getZipExtractorCommand(archivePath, extractDir)
      : {
          file: getTarProgram(),
          args: [ext === '.tar.bz2' ? '-xjf' : '-xzf', archivePath, '-C', extractDir],
          label: 'tar'
        }
  const result = await runProcess({
    program: command.file,
    args: command.args,
    timeoutMs: EXTRACT_TIMEOUT_MS,
    signal
  })
  if (result.code !== 0) {
    throw new Error(
      `Archive extraction failed (${command.label} exited ${result.code ?? 'unknown'})`
    )
  }
}

async function verifyExtractedBinary(extractDir: string, member: string): Promise<string> {
  const safeMember = normalizeAcpBinaryMemberPath(member)
  if (!safeMember) {
    throw new Error('Invalid executable path in archive')
  }
  const candidate = resolve(extractDir, ...safeMember.split('/'))
  const realRoot = await realpath(extractDir)
  const realCandidate = await realpath(candidate)
  const rel = relative(realRoot, realCandidate)
  if (!rel || rel.startsWith('..') || isAbsolute(rel)) {
    throw new Error('Archive executable escapes the target directory')
  }
  const info = await stat(realCandidate)
  if (!info.isFile()) {
    throw new Error('Archive executable is not a regular file')
  }
  if (process.platform !== 'win32') {
    await chmod(realCandidate, 0o755).catch(() => undefined)
  }
  return realCandidate
}

export async function downloadAndExtractAcpBinary(options: {
  agentId: string
  version: string
  archiveUrl: string
  archiveSha256?: string
  binaryMember: string
  userDataPath: string
  fetcher: (url: string, init?: RequestInit) => Promise<Response>
  signal?: AbortSignal
}): Promise<string> {
  const ext = archiveExtensionForUrl(options.archiveUrl)
  if (!ext) {
    throw new Error(`Unsupported binary archive format for ${options.agentId}.`)
  }
  const safeVersion = options.version.replace(/[^0-9A-Za-z._+-]/g, '_')
  const tmpDir = join(options.userDataPath, 'acp-registry', 'tmp')
  const archivePath = join(tmpDir, `${options.agentId}-${Date.now()}${ext}`)
  const extractDir = join(options.userDataPath, 'acp-registry', 'bin', options.agentId, safeVersion)
  try {
    await mkdir(tmpDir, { recursive: true })
    await downloadArchiveToFile(
      options.archiveUrl,
      archivePath,
      options.archiveSha256,
      options.fetcher,
      options.signal
    )
    await rm(extractDir, { recursive: true, force: true }).catch(() => undefined)
    await extractArchiveSafely(archivePath, ext, extractDir, options.signal)
    return await verifyExtractedBinary(extractDir, options.binaryMember)
  } catch (error) {
    await rm(extractDir, { recursive: true, force: true }).catch(() => undefined)
    throw error
  } finally {
    await rm(archivePath, { force: true }).catch(() => undefined)
  }
}
