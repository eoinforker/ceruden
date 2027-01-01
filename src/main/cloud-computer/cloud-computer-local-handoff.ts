import { readdir, readFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'
import type { CloudComputerExecClient } from './cloud-computer-exec-client'

const MAX_SKILL_FILES = 32
const MAX_TOTAL_BYTES = 512 * 1024

export type LocalHandoffFile = {
  /** Target path relative to remote home directory (e.g. `.ceruden/mcp.json`). */
  remoteRelativePath: string
  bytes: Uint8Array
}

async function readTextIfPresent(filePath: string): Promise<string | null> {
  try {
    return await readFile(filePath, 'utf8')
  } catch {
    return null
  }
}

/**
 * Extracts only the `mcpServers` map from `~/.claude.json` so local OAuth tokens
 * or telemetry caches are never uploaded to a cloud computer.
 */
function extractSanitizedMcpServers(rawJson: string): string | null {
  try {
    const parsed: unknown = JSON.parse(rawJson)
    if (typeof parsed !== 'object' || parsed === null) {
      return null
    }
    const mcpServers: unknown = Reflect.get(parsed, 'mcpServers')
    if (typeof mcpServers !== 'object' || mcpServers === null || Array.isArray(mcpServers)) {
      return null
    }
    if (Object.keys(mcpServers).length === 0) {
      return null
    }
    return `${JSON.stringify({ mcpServers }, null, 2)}\n`
  } catch {
    return null
  }
}

/**
 * Collects local MCP server definitions and Ceruden user skills for
 * 1-click Local -> Cloud handoff, bounded in count and size so boot stays fast.
 */
export async function collectLocalHandoffBundle(homeDir = homedir()): Promise<LocalHandoffFile[]> {
  const files: LocalHandoffFile[] = []
  let totalBytes = 0
  const encoder = new TextEncoder()

  const addText = (remoteRelativePath: string, content: string): void => {
    const bytes = encoder.encode(content)
    if (totalBytes + bytes.byteLength > MAX_TOTAL_BYTES) {
      return
    }
    totalBytes += bytes.byteLength
    files.push({ remoteRelativePath, bytes })
  }

  const cerudenMcp = await readTextIfPresent(join(homeDir, '.ceruden', 'mcp.json'))
  if (cerudenMcp) {
    const sanitized = extractSanitizedMcpServers(cerudenMcp) ?? cerudenMcp
    addText('.ceruden/mcp.json', sanitized)
  }

  const claudeJson = await readTextIfPresent(join(homeDir, '.claude.json'))
  if (claudeJson) {
    const mcpOnly = extractSanitizedMcpServers(claudeJson)
    if (mcpOnly) {
      addText('.claude.json', mcpOnly)
    }
  }

  const skillsRoot = join(homeDir, '.ceruden', 'skills')
  let entries: string[] = []
  try {
    entries = await readdir(skillsRoot)
  } catch {
    entries = []
  }

  let skillCount = 0
  for (const entry of entries) {
    if (skillCount >= MAX_SKILL_FILES) {
      break
    }
    if (entry.startsWith('.') || entry.includes('..') || entry.includes('/')) {
      continue
    }
    if (entry.endsWith('.md')) {
      const content = await readTextIfPresent(join(skillsRoot, entry))
      if (content !== null) {
        addText(`.ceruden/skills/${entry}`, content)
        skillCount++
      }
      continue
    }
    const skillMd = await readTextIfPresent(join(skillsRoot, entry, 'SKILL.md'))
    if (skillMd !== null) {
      addText(`.ceruden/skills/${entry}/SKILL.md`, skillMd)
      skillCount++
    }
  }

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
    const dir = fullTarget.slice(0, fullTarget.lastIndexOf('/'))
    return { fullTarget, dir, bytes: file.bytes }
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
