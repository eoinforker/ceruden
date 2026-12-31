import { createHash } from 'node:crypto'
import { mkdir, readdir, rm, stat, utimes } from 'node:fs/promises'
import module from 'node:module'
import { dirname, join, sep } from 'node:path'
import { cerudendStartRecordsDirectory } from './cerudend-start-records'

export const CERUDEND_COMPILE_CACHE_DIRNAME = '.cerudend-compile-cache'
const ENGINES_KEPT = 3

type CompileCacheModule = {
  enableCompileCache?: (directory: string) => unknown
  getCompileCacheDir?: () => string | undefined
}

async function compileCacheDirectory(
  slotDirectory: string,
  env: NodeJS.ProcessEnv
): Promise<string | null> {
  const records = await cerudendStartRecordsDirectory(slotDirectory, env)
  if (!records || records === slotDirectory) {
    return records && join(records, CERUDEND_COMPILE_CACHE_DIRNAME)
  }
  // Node never removes what it compiled for an engine that has moved or been replaced.
  const engine = createHash('sha256').update(slotDirectory).digest('hex').slice(0, 16)
  return join(records, CERUDEND_COMPILE_CACHE_DIRNAME, engine)
}

/** Keeps the engines started last, this one among them. */
export async function forgetOldCompileCaches(directory: string, now = new Date()): Promise<void> {
  await mkdir(directory, { recursive: true, mode: 0o700 })
  await utimes(directory, now, now)
  const all = dirname(directory)
  const caches = await Promise.all(
    (await readdir(all)).map(async (name) => {
      const path = join(all, name)
      return { path, usedAt: (await stat(path)).mtimeMs }
    })
  )
  const old = caches.sort((a, b) => b.usedAt - a.usedAt).slice(ENGINES_KEPT)
  await Promise.all(old.map(({ path }) => rm(path, { recursive: true, force: true })))
}

/** Fails back to compilation. */
export async function enableCerudendCompileCache(
  slotDirectory: string,
  env: NodeJS.ProcessEnv = process.env,
  api: CompileCacheModule = module
): Promise<void> {
  if (typeof api.enableCompileCache !== 'function') {
    return
  }
  try {
    const directory = await compileCacheDirectory(slotDirectory, env)
    if (directory) {
      if (dirname(directory) !== slotDirectory) {
        void forgetOldCompileCaches(directory).catch(() => {})
      }
      api.enableCompileCache(directory)
    }
  } catch {
    // Unwritable folders or older runtimes compile without a cache.
  }
}

/** Disposable children only: user-process descendants must not inherit these cache paths. */
export async function cerudendCompileCacheEnv(
  slotDirectory: string,
  api: CompileCacheModule = module,
  env: NodeJS.ProcessEnv = process.env
): Promise<Record<string, string>> {
  const active = api.getCompileCacheDir?.()
  const directory = active ? await compileCacheDirectory(slotDirectory, env) : null
  // An operator's own cache is active elsewhere, and the child inherits it.
  return directory && active?.startsWith(directory + sep) ? { NODE_COMPILE_CACHE: directory } : {}
}
