import { mkdir, readFile, realpath, rename, stat, unlink, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { getAppEnvironment, hasAppEnvironment } from '../../../shared/app-lifecycle/app-environment'
import { parseClaudeCliVersion } from './claude-hook-event-versions'

// Version-manager shims and small wrapper scripts can dispatch by cwd; direct binaries cannot.
const CWD_SHIM_SEGMENT = /(?:^|[\\/])(?:shims|\.volta)(?:[\\/]|$)/i
const DIRECT_BINARY_MIN_BYTES = 1_000_000
const VERSION_CACHE_FILENAME = 'claude-cli-version-cache.json'
const VERSION_CACHE_SCHEMA_VERSION = 1

export function defaultClaudeVersionCachePath(): string | null {
  return hasAppEnvironment()
    ? join(getAppEnvironment().getPath('userData'), VERSION_CACHE_FILENAME)
    : null
}

// Key by resolved file, mtime and size (plus cwd for shims/wrappers) to survive self-updates.
export async function claudeBinaryKey(command: string, cwd: string): Promise<string | null> {
  try {
    const target = await realpath(command)
    const info = await stat(target)
    const needsCwd =
      CWD_SHIM_SEGMENT.test(command) ||
      CWD_SHIM_SEGMENT.test(target) ||
      info.size < DIRECT_BINARY_MIN_BYTES
    return needsCwd
      ? `${target}\n${info.mtimeMs}\n${info.size}\n${cwd}`
      : `${target}\n${info.mtimeMs}\n${info.size}`
  } catch {
    return null
  }
}

function readPersistedVersions(raw: unknown): [string, string][] {
  if (typeof raw !== 'object' || raw === null) {
    return []
  }
  const version = Reflect.get(raw, 'version')
  const entries = Reflect.get(raw, 'entries')
  if (version !== VERSION_CACHE_SCHEMA_VERSION || typeof entries !== 'object' || entries === null) {
    return []
  }
  const valid: [string, string][] = []
  for (const [key, value] of Object.entries(entries)) {
    if (typeof value === 'string' && parseClaudeCliVersion(value) !== null) {
      valid.push([key, value])
    }
  }
  return valid
}

export type ClaudeCliVersionDiskCache = {
  loadOnce: (onEntry: (key: string, version: string) => void) => Promise<void>
  save: (entries: ReadonlyMap<string, string>) => void
}

/** Lazy-loaded atomic JSON cache for discovered Claude CLI versions across restarts. */
export function createClaudeCliVersionDiskCache(
  cachePath?: () => string | null
): ClaudeCliVersionDiskCache {
  let loaded: Promise<void> | null = null
  let persistChain: Promise<void> = Promise.resolve()
  let persistSeq = 0

  return {
    loadOnce: (onEntry) => {
      if (loaded) {
        return loaded
      }
      const file = cachePath?.() ?? null
      if (!file) {
        loaded = Promise.resolve()
        return loaded
      }
      loaded = readFile(file, 'utf8')
        .then((content) => {
          const parsed: unknown = JSON.parse(content)
          for (const [key, version] of readPersistedVersions(parsed)) {
            onEntry(key, version)
          }
        })
        .catch(() => {
          // Missing or corrupt cache falls back cleanly to a fresh version probe.
        })
      return loaded
    },
    save: (entries) => {
      const file = cachePath?.() ?? null
      if (!file) {
        return
      }
      const payload = JSON.stringify({
        version: VERSION_CACHE_SCHEMA_VERSION,
        entries: Object.fromEntries(entries)
      })
      const seq = ++persistSeq
      persistChain = persistChain
        .then(async () => {
          const tmp = `${file}.${process.pid}.${seq}.tmp`
          try {
            await mkdir(dirname(file), { recursive: true })
            await writeFile(tmp, payload, 'utf8')
            await rename(tmp, file)
          } catch {
            await unlink(tmp).catch(() => {})
          }
        })
        .catch(() => {})
    }
  }
}
