// What the person waved away, in ~/.ceruden/unfinished-work.json.
import { readFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { z } from 'zod'
import {
  UNFINISHED_WORK_LIMITS,
  type UnfinishedDismissals
} from '../../shared/unfinished-work/unfinished-work'
import { lazyZodSchema } from '../../shared/schema/lazy-zod-schema'
import { writeAtomicStateFile } from '../telegram/telegram-state-file'

const Saved = lazyZodSchema(() => z.object({ dismissed: z.record(z.string(), z.string()) }))

let writes: Promise<unknown> = Promise.resolve()

const file = (): string => join(homedir(), '.ceruden', 'unfinished-work.json')

export async function readUnfinishedDismissals(path = file()): Promise<UnfinishedDismissals> {
  try {
    return Saved.parse(JSON.parse(await readFile(path, 'utf8'))).dismissed
  } catch (error) {
    // A missing or damaged file only brings dismissed rows back.
    if (error instanceof SyntaxError || error instanceof z.ZodError) {
      return {}
    }
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') {
      return {}
    }
    throw error
  }
}

export function dismissUnfinished(key: string, fingerprint: string, path = file()): Promise<void> {
  const run = writes.then(async () => {
    const entries = Object.entries(await readUnfinishedDismissals(path)).filter(
      ([saved]) => saved !== key
    )
    const kept = [...entries, [key, fingerprint]].slice(-UNFINISHED_WORK_LIMITS.dismissals)
    await writeAtomicStateFile(path, `${JSON.stringify({ dismissed: Object.fromEntries(kept) })}\n`)
  })
  writes = run.catch(() => undefined)
  return run
}
