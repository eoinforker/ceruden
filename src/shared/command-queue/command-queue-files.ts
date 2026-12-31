// The queue itself: one small file per command in ~/.ceruden/command-queue. Files, so that it works
// with Ceruden closed and a command that dies leaves nothing holding a place.
import { randomBytes } from 'node:crypto'
import {
  mkdir,
  readdir,
  readFile,
  rename,
  rmdir,
  stat,
  unlink,
  utimes,
  writeFile
} from 'node:fs/promises'
import { availableParallelism, homedir, totalmem } from 'node:os'
import { join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { z } from 'zod'
import { lazyZodSchema } from '../schema/lazy-zod-schema'
import {
  commandsAtOnce,
  MAX_AT_ONCE,
  mayStart,
  queueView,
  type CommandQueueView,
  type QueuedCommand
} from './command-queue'

/** A live command touches its file this often. A silent one holds no place, even if another process
 *  has since been given its number. */
const HEARTBEAT_MS = 10_000
const SILENT_MS = 90_000
const FORGOTTEN_MS = 24 * 60 * 60_000
const LOCK_STALE_MS = 10_000
const LOCK_RETRY_MS = 25

const ID = /^[a-z0-9]{1,16}-[a-f0-9]{12}$/

const QueuedCommandSchema = lazyZodSchema(() =>
  z.object({
    id: z.string().regex(ID),
    pid: z.number().int().positive(),
    command: z.string(),
    folder: z.string(),
    lane: z.string(),
    queuedAt: z.number(),
    startedAt: z.number().optional()
  })
)
const SettingsSchema = lazyZodSchema(() =>
  z.object({ atOnce: z.number().int().min(1).max(MAX_AT_ONCE).optional() })
)

const codeOf = (error: unknown): unknown =>
  error instanceof Error && 'code' in error ? error.code : undefined

const ignoreGone = (error: unknown): void => {
  if (codeOf(error) !== 'ENOENT') {
    throw error
  }
}

function processAlive(pid: number): boolean {
  try {
    process.kill(pid, 0)
    return true
  } catch (error) {
    return codeOf(error) !== 'ESRCH'
  }
}

export class CommandQueueFiles {
  private lastBeat = 0

  constructor(private readonly dir = join(homedir(), '.ceruden', 'command-queue')) {}

  async add(command: Pick<QueuedCommand, 'command' | 'folder' | 'lane'>): Promise<QueuedCommand> {
    const queuedAt = Date.now()
    const queued: QueuedCommand = {
      ...command,
      id: `${queuedAt.toString(36)}-${randomBytes(6).toString('hex')}`,
      pid: process.pid,
      queuedAt
    }
    await mkdir(this.dir, { recursive: true, mode: 0o700 })
    await this.write(queued)
    return queued
  }

  /** Starts it if it is its turn; no two commands can take the same place. */
  async start(id: string): Promise<{ started: boolean; commands: QueuedCommand[] }> {
    return this.locked(async () => {
      const commands = await this.commands()
      const mine = commands.find((command) => command.id === id)
      const started = mine !== undefined && mayStart(commands, id, (await this.limit()).atOnce)
      if (mine && started) {
        await this.write({ ...mine, startedAt: Date.now() })
      }
      return { started, commands }
    })
  }

  /** Call it often: it says the command is alive, and answers whether someone asked it to stop. */
  async heartbeat(id: string): Promise<{ stopAsked: boolean }> {
    if (Date.now() - this.lastBeat >= HEARTBEAT_MS) {
      const now = new Date()
      this.lastBeat = now.getTime()
      await utimes(this.file(id), now, now).catch(ignoreGone)
    }
    return {
      stopAsked: await stat(this.stopFile(id)).then(
        () => true,
        () => false
      )
    }
  }

  async finish(id: string): Promise<void> {
    await unlink(this.file(id)).catch(ignoreGone)
    await unlink(this.stopFile(id)).catch(ignoreGone)
  }

  /** Asks the command's own `ceru queue` to end it; false when it is not in the queue. */
  async stop(id: string): Promise<boolean> {
    if (!ID.test(id) || !(await this.commands()).some((command) => command.id === id)) {
      return false
    }
    await writeFile(this.stopFile(id), '', { mode: 0o600 })
    return true
  }

  async view(): Promise<CommandQueueView> {
    return { ...queueView(await this.commands()), ...(await this.limit()) }
  }

  /** Null goes back to what suits this computer. */
  async setLimit(atOnce: number | null): Promise<void> {
    const settings = SettingsSchema.parse(atOnce === null ? {} : { atOnce })
    await mkdir(this.dir, { recursive: true, mode: 0o700 })
    await this.replace(join(this.dir, 'settings'), JSON.stringify(settings))
  }

  private async limit(): Promise<Pick<CommandQueueView, 'atOnce' | 'chosen'>> {
    const text = await readFile(join(this.dir, 'settings'), 'utf8').catch(() => '{}')
    const chosen = SettingsSchema.safeParse(parsed(text)).data?.atOnce
    return {
      atOnce: chosen ?? commandsAtOnce(availableParallelism(), totalmem()),
      chosen: chosen !== undefined
    }
  }

  private async commands(): Promise<QueuedCommand[]> {
    const names = await readdir(this.dir).catch((error: unknown) => {
      ignoreGone(error)
      return []
    })
    const read = await Promise.all(
      names.filter((name) => name.endsWith('.json')).map((name) => this.command(name))
    )
    return read.filter((command) => command !== null)
  }

  private async command(name: string): Promise<QueuedCommand | null> {
    const file = join(this.dir, name)
    try {
      const [text, { mtimeMs }] = await Promise.all([readFile(file, 'utf8'), stat(file)])
      const { data } = QueuedCommandSchema.safeParse(parsed(text))
      const silentFor = Date.now() - mtimeMs
      if (data && (silentFor > FORGOTTEN_MS || !processAlive(data.pid))) {
        await this.finish(data.id)
        return null
      }
      // One that slept with the computer counts again from its next heartbeat.
      return data && silentFor < SILENT_MS ? data : null
    } catch (error) {
      ignoreGone(error)
    }
    return null
  }

  private file(id: string): string {
    return join(this.dir, `${id}.json`)
  }

  private stopFile(id: string): string {
    return join(this.dir, `${id}.stop`)
  }

  private write(command: QueuedCommand): Promise<void> {
    return this.replace(this.file(command.id), JSON.stringify(command))
  }

  private async replace(file: string, text: string): Promise<void> {
    const temporary = `${file}.${randomBytes(4).toString('hex')}.tmp`
    await writeFile(temporary, text, { mode: 0o600 })
    await rename(temporary, file)
  }

  /** Held for milliseconds; one left by a process that died in them is taken over. */
  private async locked<T>(work: () => Promise<T>): Promise<T> {
    const lock = join(this.dir, 'lock')
    for (;;) {
      try {
        await mkdir(lock)
        break
      } catch (error) {
        // Windows answers EPERM while another process is removing it.
        if (codeOf(error) !== 'EEXIST' && codeOf(error) !== 'EPERM') {
          throw error
        }
        const heldSince = await stat(lock).then(
          ({ mtimeMs }) => mtimeMs,
          () => Date.now()
        )
        if (Date.now() - heldSince > LOCK_STALE_MS) {
          await rmdir(lock).catch(ignoreGone)
        }
        await sleep(LOCK_RETRY_MS)
      }
    }
    try {
      return await work()
    } finally {
      await rmdir(lock).catch(ignoreGone)
    }
  }
}

function parsed(text: string): unknown {
  try {
    return JSON.parse(text)
  } catch {
    return null
  }
}
