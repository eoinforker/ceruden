import { randomUUID } from 'node:crypto'
import { access, mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { resolveOpenCodeConfigDirectory } from '../../shared/agent-launch/plugins/opencode/opencode-config-directory'
import {
  FREE_STARTER_MODEL,
  type FreeStarterConfigAction
} from '../../shared/onboarding/free-starter'

export type EnsureOpenCodeFreeStarterConfigOptions = {
  env?: NodeJS.ProcessEnv | Record<string, string>
  homeDirectory?: string
  model?: string
}

export type EnsureOpenCodeFreeStarterConfigResult = {
  action: FreeStarterConfigAction
  model: string
  configPath: string
}

async function fileExists(filePath: string): Promise<boolean> {
  try {
    await access(filePath)
    return true
  } catch {
    return false
  }
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

async function writeFileAtomically(filePath: string, content: string): Promise<void> {
  const tempPath = `${filePath}.${randomUUID()}.tmp`
  try {
    await writeFile(tempPath, content, { encoding: 'utf8', mode: 0o600 })
    await rename(tempPath, filePath)
  } catch (error) {
    await rm(tempPath, { force: true }).catch(() => undefined)
    throw error
  }
}

/**
 * Ensures OpenCode defaults to a free no-account starter model without overwriting any
 * existing OpenCode, Claude, Codex, or Gemini credentials or user-configured models.
 */
export async function ensureOpenCodeFreeStarterConfig(
  options: EnsureOpenCodeFreeStarterConfigOptions = {}
): Promise<EnsureOpenCodeFreeStarterConfigResult> {
  const env = options.env ?? process.env
  const homeDirectory = options.homeDirectory ?? homedir()
  const model = options.model?.trim() || FREE_STARTER_MODEL
  const configDir = resolveOpenCodeConfigDirectory(env, homeDirectory, 'opencode')
  const configPath = join(configDir, 'opencode.json')

  // Respect explicit OpenCode config overrides without touching user-managed locations.
  if (env.OPENCODE_CONFIG?.trim() || env.OPENCODE_CONFIG_DIR?.trim()) {
    return { action: 'preserved', model, configPath }
  }

  // If the user already maintains an alternate OpenCode config file, keep it untouched.
  const alternateConfigPaths = [
    join(configDir, 'opencode.jsonc'),
    join(configDir, 'config.json'),
    join(homeDirectory, '.opencode', 'opencode.json'),
    join(homeDirectory, '.opencode', 'opencode.jsonc')
  ]
  const alternateExists = await Promise.all(alternateConfigPaths.map(fileExists))
  if (alternateExists.some(Boolean)) {
    return { action: 'preserved', model, configPath }
  }

  let existingRaw: string | null = null
  try {
    existingRaw = await readFile(configPath, 'utf8')
  } catch (error) {
    if (!isPlainRecord(error) || error.code !== 'ENOENT') {
      throw error
    }
  }

  if (existingRaw === null) {
    await mkdir(configDir, { recursive: true })
    await writeFileAtomically(configPath, `${JSON.stringify({ model }, null, 2)}\n`)
    return { action: 'created', model, configPath }
  }

  let parsed: unknown
  try {
    parsed = existingRaw.trim() ? JSON.parse(existingRaw) : {}
  } catch {
    // Preserve JSONC or custom content rather than risking data loss.
    return { action: 'preserved', model, configPath }
  }

  if (!isPlainRecord(parsed)) {
    return { action: 'preserved', model, configPath }
  }

  const existingModel = typeof parsed.model === 'string' ? parsed.model.trim() : ''
  if (existingModel.length > 0) {
    return { action: 'preserved', model: existingModel, configPath }
  }

  if (parsed.provider !== undefined) {
    return { action: 'preserved', model, configPath }
  }

  await writeFileAtomically(configPath, `${JSON.stringify({ ...parsed, model }, null, 2)}\n`)
  return { action: 'updated', model, configPath }
}
