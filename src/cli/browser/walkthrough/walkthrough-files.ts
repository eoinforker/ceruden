import { randomBytes } from 'node:crypto'
import { existsSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { z } from 'zod'
import { NATIVE_CHAT_SCRATCH_DIR_ENV } from '../../../shared/native-chat/native-chat-scratch-env'
import { lazyZodSchema } from '../../../shared/schema/lazy-zod-schema'
import { RuntimeClientError } from '../../runtime/connection/types'
import {
  cleanupExpiredCliTempFiles,
  ownedCliTempDir
} from '../../screenshots/cli-screenshot-temp-file'

/** A chat shows at most 32 pictures per page. */
export const WALKTHROUGH_MAX_STEPS = 30

const WalkthroughSchema = lazyZodSchema(() =>
  z.object({
    title: z.string(),
    steps: z.array(
      z.object({
        text: z.string(),
        note: z.string().optional(),
        result: z.enum(['passed', 'failed']).optional(),
        image: z.string().regex(/^walkthrough-[0-9a-f]{12}-\d{2}\.(png|jpg)$/),
        width: z.number().positive(),
        height: z.number().positive(),
        /** Where the pointer goes, as fractions of the picture. */
        point: z.object({ x: z.number(), y: z.number() }).optional()
      })
    )
  })
)
export type Walkthrough = z.infer<typeof WalkthroughSchema>
export type WalkthroughStep = Walkthrough['steps'][number]

/** This chat's own folder when it has one here; a chat can only show pictures kept there. */
export function walkthroughFolder(): { path: string; inChat: boolean } {
  const chat = process.env[NATIVE_CHAT_SCRATCH_DIR_ENV]
  if (chat && existsSync(chat) && statSync(chat).isDirectory()) {
    return { path: chat, inChat: true }
  }
  const path = ownedCliTempDir({
    envVar: 'CERUDEN_WALKTHROUGH_TMPDIR',
    dirName: 'ceruden-walkthroughs'
  })
  cleanupExpiredCliTempFiles(path)
  return { path, inChat: false }
}

function statePath(folder: string, id: string): string {
  if (!/^[0-9a-f]{12}$/.test(id)) {
    throw new RuntimeClientError('invalid_argument', '--id must be one `walkthrough start` printed')
  }
  return join(folder, `walkthrough-${id}.json`)
}

export function createWalkthrough(folder: string, title: string): string {
  const id = randomBytes(6).toString('hex')
  writeWalkthrough(folder, id, { title, steps: [] })
  return id
}

export function readWalkthrough(folder: string, id: string): Walkthrough {
  const path = statePath(folder, id)
  if (!existsSync(path)) {
    throw new RuntimeClientError(
      'invalid_argument',
      `No walkthrough ${id} here. Start one with \`walkthrough start\`.`
    )
  }
  return WalkthroughSchema.parse(JSON.parse(readFileSync(path, 'utf8')))
}

export function writeWalkthrough(folder: string, id: string, value: Walkthrough): void {
  const path = statePath(folder, id)
  // A half-written file would lose every earlier step.
  writeFileSync(`${path}.tmp`, JSON.stringify(value), { mode: 0o600 })
  renameSync(`${path}.tmp`, path)
}
