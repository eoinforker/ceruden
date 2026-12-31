import type { Stats } from 'node:fs'
import { stat } from 'node:fs/promises'
import { readNodeFileWithinLimit } from '../../shared/file-content/node-bounded-file-reader'
import { resolveHookCommandSourcePolicy } from '../../shared/workspace-setup/hooks/hook-command-source-policy'
import type { WorkspaceHookOwner } from '../../shared/workspace-setup/hooks/workspace-hook-owner'
import { parseCerudenYaml } from '../../shared/workspace-setup/ceruden-yaml'
import { MAX_CERUDEN_YAML_BYTES } from '../../shared/workspace-setup/ceruden-yaml-file-limit'
import type { CerudenHooks } from '../../shared/workspace-setup/ceruden-yaml-hook-types'
import { getEffectiveHooksFromConfig } from './effective-hook-config'
import { cerudenYamlPath } from './ceruden-yaml-path'

const MAX_CACHED_CERUDEN_YAML_ENTRIES = 128

const cachedCerudenYamlHooks = new Map<
  string,
  { fingerprint: string; hooks: CerudenHooks | null }
>()
const inFlightCerudenYamlLoads = new Map<string, Promise<CerudenHooks | null>>()

const statFingerprint = (s: Stats): string => `${s.mtimeMs}:${s.ctimeMs}:${s.size}:${s.ino}`

function rememberCerudenYamlHooks(
  path: string,
  fingerprint: string,
  hooks: CerudenHooks | null
): void {
  cachedCerudenYamlHooks.delete(path)
  cachedCerudenYamlHooks.set(path, { fingerprint, hooks })
  if (cachedCerudenYamlHooks.size > MAX_CACHED_CERUDEN_YAML_ENTRIES) {
    const oldest = cachedCerudenYamlHooks.keys().next().value
    if (oldest !== undefined) {
      cachedCerudenYamlHooks.delete(oldest)
    }
  }
}

export async function loadHooksAsync(repoPath: string): Promise<CerudenHooks | null> {
  const yamlPath = cerudenYamlPath(repoPath)
  let fileStats: Stats
  try {
    fileStats = await stat(yamlPath)
  } catch {
    cachedCerudenYamlHooks.delete(yamlPath)
    return null
  }
  if (!fileStats.isFile() || fileStats.size > MAX_CERUDEN_YAML_BYTES) {
    cachedCerudenYamlHooks.delete(yamlPath)
    return null
  }
  const fingerprint = statFingerprint(fileStats)
  const cached = cachedCerudenYamlHooks.get(yamlPath)
  if (cached?.fingerprint === fingerprint) {
    rememberCerudenYamlHooks(yamlPath, cached.fingerprint, cached.hooks)
    return cached.hooks
  }
  // Key pending loads by path + stat fingerprint so edits during an in-flight read never serve stale hooks.
  const loadKey = `${yamlPath}\0${fingerprint}`
  const pending = inFlightCerudenYamlLoads.get(loadKey)
  if (pending) {
    return pending
  }
  const load = readNodeFileWithinLimit(yamlPath, MAX_CERUDEN_YAML_BYTES, { regularFileOnly: true })
    .then(({ buffer, stats: readStats }) => {
      const hooks = parseCerudenYaml(buffer.toString('utf-8'))
      rememberCerudenYamlHooks(yamlPath, statFingerprint(readStats), hooks)
      return hooks
    })
    .catch(() => {
      cachedCerudenYamlHooks.delete(yamlPath)
      return null
    })
    .finally(() => {
      if (inFlightCerudenYamlLoads.get(loadKey) === load) {
        inFlightCerudenYamlLoads.delete(loadKey)
      }
    })
  inFlightCerudenYamlLoads.set(loadKey, load)
  return load
}

export async function hasEffectiveArchiveScriptAsync(
  repo: WorkspaceHookOwner,
  worktreePath?: string,
  options: { canReadFilesystem?: () => Promise<boolean> } = {}
): Promise<boolean> {
  const localArchive = repo.hookSettings?.scripts.archive?.trim()
  const policy = resolveHookCommandSourcePolicy(repo.hookSettings?.commandSourcePolicy, {
    hasLocalScript: Boolean(localArchive)
  })
  if (policy === 'local-only') {
    return Boolean(localArchive)
  }
  if (policy === 'run-both' && localArchive) {
    return true
  }
  if (options.canReadFilesystem && !(await options.canReadFilesystem())) {
    return false
  }
  const yamlHooks = await loadHooksAsync(worktreePath ?? repo.path)
  return Boolean(getEffectiveHooksFromConfig(repo, yamlHooks)?.scripts.archive)
}
