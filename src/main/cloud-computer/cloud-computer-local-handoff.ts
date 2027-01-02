import { readdir, readFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'
import type { CloudComputerExecClient } from './cloud-computer-exec-client'

const MAX_SKILL_FILES = 48
const MAX_SINGLE_FILE_BYTES = 128 * 1024
const MAX_TOTAL_BYTES = 512 * 1024

const SENSITIVE_KEY_PATTERN =
  /api[-_]?key|token|secret|password|passwd|credential|auth(?:orization)?|cookie|private[-_]?key|bearer|session[-_]?id|access[-_]?key|signing[-_]?key/i
const SENSITIVE_ENV_KEY_PATTERN =
  /key|token|secret|pass|pwd|auth|cred|cookie|cert|private|bearer|dsn|database_url|connection_string|webhook/i
const SECRET_VALUE_PATTERN =
  /(?:^|\s)(?:sk-(?:ant-|proj-)?[A-Za-z0-9_-]{12,}|gh[pousr]_[A-Za-z0-9_]{16,}|github_pat_[A-Za-z0-9_]{16,}|xox[baprs]-[A-Za-z0-9-]{10,}|(?:AKIA|ASIA|AIDA|AROA|AIPA)[0-9A-Z]{16}|AIza[0-9A-Za-z_-]{35}|ya29\.[0-9A-Za-z_-]+|eyJ[A-Za-z0-9_-]+\.eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+|Bearer\s+\S{8,}|Basic\s+[A-Za-z0-9+/=]{12,})/
const SENSITIVE_TOML_SECTION_PATTERN =
  /^\[(?:["']?(?:auth|credentials?|secrets?|tokens?)["']?(?:\.|\])|.*?\.(?:auth|credentials?|secrets?|tokens?)\])/i
const TOML_ENV_SECTION_PATTERN = /^\[(?:env|[^\]]+\.env)\]$/i
const TOML_ASSIGNMENT_PATTERN = /^\s*(?:"([^"]+)"|'([^']+)'|([A-Za-z0-9_.-]+))\s*=(.*)$/

const OPENCODE_ALLOWED_JSON_FILES = ['opencode.json', 'config.json'] as const
const OPENCODE_ALLOWED_TEXT_FILES = ['AGENTS.md', 'instructions.md'] as const

export type LocalHandoffFile = {
  /** Target path relative to remote home directory (e.g. `.ceruden/mcp.json`). */
  remoteRelativePath: string
  bytes: Uint8Array
}

async function readTextIfPresent(filePath: string): Promise<string | null> {
  return readFile(filePath, 'utf8').catch(() => null)
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function looksLikeSecretValue(value: unknown): boolean {
  return typeof value === 'string' && SECRET_VALUE_PATTERN.test(value)
}

function sanitizeJsonValue(value: unknown, insideEnv = false): unknown {
  if (Array.isArray(value)) {
    return value
      .filter((item) => !looksLikeSecretValue(item))
      .map((item) => sanitizeJsonValue(item))
  }
  if (!isPlainRecord(value)) {
    return value
  }
  const keyPattern = insideEnv ? SENSITIVE_ENV_KEY_PATTERN : SENSITIVE_KEY_PATTERN
  const out: Record<string, unknown> = {}
  for (const [key, entry] of Object.entries(value)) {
    if (keyPattern.test(key) || looksLikeSecretValue(entry)) {
      continue
    }
    const cleaned = sanitizeJsonValue(entry, !insideEnv && key.toLowerCase() === 'env')
    if (isPlainRecord(cleaned) && Object.keys(cleaned).length === 0) {
      continue
    }
    out[key] = cleaned
  }
  return out
}

/** Parses and recursively scrubs secret keys, env secrets, and token literals from JSON config. */
export function sanitizeJsonConfig(rawJson: string): string | null {
  try {
    const parsed: unknown = JSON.parse(rawJson)
    if (!isPlainRecord(parsed)) {
      return null
    }
    const sanitized = sanitizeJsonValue(parsed)
    return isPlainRecord(sanitized) && Object.keys(sanitized).length > 0
      ? `${JSON.stringify(sanitized, null, 2)}\n`
      : null
  } catch {
    return null
  }
}

/** Strips sensitive sections, secret keys, and token literals from TOML configs like Codex config.toml. */
export function sanitizeTomlConfig(rawToml: string): string | null {
  const out: string[] = []
  let skipSection = false
  let inEnvSection = false
  let pendingHeader: string | null = null

  for (const line of rawToml.split(/\r?\n/)) {
    const trimmed = line.trim()
    if (trimmed.startsWith('[')) {
      pendingHeader = null
      skipSection = SENSITIVE_TOML_SECTION_PATTERN.test(trimmed)
      inEnvSection = !skipSection && TOML_ENV_SECTION_PATTERN.test(trimmed)
      if (!skipSection) {
        if (inEnvSection) {
          pendingHeader = line
        } else {
          out.push(line)
        }
      }
      continue
    }
    if (skipSection) {
      continue
    }
    if (trimmed === '' || trimmed.startsWith('#')) {
      if (!inEnvSection) {
        out.push(line)
      }
      continue
    }
    const match = TOML_ASSIGNMENT_PATTERN.exec(line)
    if (match) {
      const key = match[1] ?? match[2] ?? match[3] ?? ''
      const keyPattern = inEnvSection ? SENSITIVE_ENV_KEY_PATTERN : SENSITIVE_KEY_PATTERN
      if (keyPattern.test(key) || SECRET_VALUE_PATTERN.test(match[4] ?? '')) {
        continue
      }
    } else if (SECRET_VALUE_PATTERN.test(line)) {
      continue
    }
    if (pendingHeader !== null) {
      out.push(pendingHeader)
      pendingHeader = null
    }
    out.push(line)
  }
  const result = out.join('\n').trim()
  return result === '' ? null : `${result}\n`
}

function extractSanitizedMcpServers(rawJson: string): string | null {
  try {
    const parsed: unknown = JSON.parse(rawJson)
    if (!isPlainRecord(parsed)) {
      return null
    }
    const mcpServers: unknown = Reflect.get(parsed, 'mcpServers')
    if (!isPlainRecord(mcpServers) || Object.keys(mcpServers).length === 0) {
      return null
    }
    const sanitized = sanitizeJsonValue(mcpServers)
    return isPlainRecord(sanitized) && Object.keys(sanitized).length > 0
      ? `${JSON.stringify({ mcpServers: sanitized }, null, 2)}\n`
      : null
  } catch {
    return null
  }
}

async function collectSkillsDirectory(
  homeDir: string,
  segments: readonly string[],
  addText: (remoteRelativePath: string, content: string) => boolean,
  state: { skillCount: number }
): Promise<void> {
  const skillsRoot = join(homeDir, ...segments)
  const remotePrefix = segments.join('/')
  const entries = await readdir(skillsRoot).then(
    (list) => list.sort(),
    () => []
  )
  for (const entry of entries) {
    if (state.skillCount >= MAX_SKILL_FILES) {
      break
    }
    if (
      entry.startsWith('.') ||
      entry.includes('..') ||
      entry.includes('/') ||
      entry.includes('\\')
    ) {
      continue
    }
    const isMarkdown = entry.endsWith('.md')
    const content = await readTextIfPresent(
      isMarkdown ? join(skillsRoot, entry) : join(skillsRoot, entry, 'SKILL.md')
    )
    const target = isMarkdown ? `${remotePrefix}/${entry}` : `${remotePrefix}/${entry}/SKILL.md`
    if (content !== null && addText(target, content)) {
      state.skillCount++
    }
  }
}

/** Collects sanitized local MCP configs, agent instructions, and skills for Local -> Cloud handoff. */
export async function collectLocalHandoffBundle(homeDir = homedir()): Promise<LocalHandoffFile[]> {
  const files: LocalHandoffFile[] = []
  let totalBytes = 0
  const encoder = new TextEncoder()

  const addText = (remoteRelativePath: string, content: string): boolean => {
    const bytes = encoder.encode(content)
    if (bytes.byteLength === 0 || bytes.byteLength > MAX_SINGLE_FILE_BYTES) {
      return false
    }
    if (totalBytes + bytes.byteLength > MAX_TOTAL_BYTES) {
      return false
    }
    totalBytes += bytes.byteLength
    files.push({ remoteRelativePath, bytes })
    return true
  }

  const singleFiles: readonly [readonly string[], (raw: string) => string | null][] = [
    [['.ceruden', 'mcp.json'], (raw) => extractSanitizedMcpServers(raw) ?? sanitizeJsonConfig(raw)],
    [['.claude.json'], extractSanitizedMcpServers],
    [['.claude', 'CLAUDE.md'], (raw) => raw],
    [['.claude', 'settings.json'], sanitizeJsonConfig],
    [['.codex', 'AGENTS.md'], (raw) => raw],
    [['.codex', 'config.toml'], sanitizeTomlConfig],
    ...OPENCODE_ALLOWED_JSON_FILES.map(
      (name): [readonly string[], (raw: string) => string | null] => [
        ['.config', 'opencode', name],
        sanitizeJsonConfig
      ]
    ),
    ...OPENCODE_ALLOWED_TEXT_FILES.map(
      (name): [readonly string[], (raw: string) => string | null] => [
        ['.config', 'opencode', name],
        (raw) => raw
      ]
    )
  ]

  for (const [segments, transform] of singleFiles) {
    const raw = await readTextIfPresent(join(homeDir, ...segments))
    const sanitized = raw !== null ? transform(raw) : null
    if (sanitized) {
      addText(segments.join('/'), sanitized)
    }
  }

  const skillState = { skillCount: 0 }
  await collectSkillsDirectory(homeDir, ['.ceruden', 'skills'], addText, skillState)
  await collectSkillsDirectory(homeDir, ['.agents', 'skills'], addText, skillState)
  await collectSkillsDirectory(homeDir, ['.config', 'opencode', 'skills'], addText, skillState)
  return files
}

function shellQuote(value: string): string {
  return `'${value.replaceAll("'", "'\\''")}'`
}

/** Uploads local MCP configs and skills into a newly created cloud computer. */
export async function syncLocalConfigToCloudComputer(
  client: CloudComputerExecClient,
  sandboxId: string,
  options: { homeDir?: string; signal?: AbortSignal } = {}
): Promise<number> {
  const bundle = await collectLocalHandoffBundle(options.homeDir)
  if (bundle.length === 0) {
    return 0
  }
  const homeRes = await client.run(
    sandboxId,
    { command: 'printf "%s" "$HOME"', timeoutSeconds: 15 },
    options.signal
  )
  const remoteHome = ((homeRes.stdout ?? '').trim() || '/root').replace(/\/+$/, '')
  const targets = bundle.map((file) => {
    const fullTarget = `${remoteHome}/${file.remoteRelativePath}`
    return { fullTarget, dir: fullTarget.slice(0, fullTarget.lastIndexOf('/')), bytes: file.bytes }
  })
  const uniqueDirs = [...new Set(targets.map((target) => target.dir).filter(Boolean))]
  if (uniqueDirs.length > 0) {
    await client.run(
      sandboxId,
      { command: `mkdir -p ${uniqueDirs.map(shellQuote).join(' ')}`, timeoutSeconds: 30 },
      options.signal
    )
  }
  let uploaded = 0
  for (const target of targets) {
    await client.upload(sandboxId, target.fullTarget, target.bytes, options.signal)
    uploaded++
  }
  return uploaded
}

/** Non-fatal local MCP/skill handoff with progress logging; rethrows aborts. */
export async function syncLocalConfigWithLog(
  client: CloudComputerExecClient,
  sandboxId: string,
  write: (line: string) => void,
  signal?: AbortSignal
): Promise<void> {
  try {
    const synced = await syncLocalConfigToCloudComputer(client, sandboxId, signal ? { signal } : {})
    if (synced > 0) {
      write(`Synced ${synced} local MCP/skill file(s)`)
    }
  } catch (error) {
    signal?.throwIfAborted()
    if (error instanceof Error && error.name === 'AbortError') {
      throw error
    }
    write('Couldn’t copy local MCP/skill files, continuing')
  }
}
