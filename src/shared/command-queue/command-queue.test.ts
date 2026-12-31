import { mkdir, mkdtemp, readdir, readFile, rmdir, stat, utimes, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { beforeEach, describe, expect, it } from 'vitest'
import { commandsAtOnce, mayStart, type QueuedCommand } from './command-queue'
import { CommandQueueFiles } from './command-queue-files'

const GIB = 1024 ** 3

describe('whose turn it is', () => {
  const command = (id: string, lane: string, startedAt?: number): QueuedCommand => ({
    id,
    pid: 1,
    command: id,
    folder: lane,
    lane,
    queuedAt: Number(id),
    ...(startedAt === undefined ? {} : { startedAt })
  })

  it('goes in order, and lets others past one held up only by its lane', () => {
    const queue = [command('1', 'a', 5), command('2', 'a'), command('3', 'b'), command('4', 'c')]
    const allowed = (atOnce: number): string[] =>
      ['2', '3', '4'].filter((id) => mayStart(queue, id, atOnce))
    expect(allowed(1)).toEqual([])
    expect(allowed(2)).toEqual(['3'])
    expect(allowed(3)).toEqual(['3', '4'])
  })

  it('allows more at once on a bigger computer', () => {
    expect(commandsAtOnce(2, 4 * GIB)).toBe(1)
    expect(commandsAtOnce(8, 15.4 * GIB)).toBe(2)
    expect(commandsAtOnce(64, 256 * GIB)).toBe(4)
  })
})

describe('CommandQueueFiles', () => {
  let dir: string
  let queue: CommandQueueFiles
  const add = (lane: string): Promise<QueuedCommand> =>
    queue.add({ command: 'pnpm test', folder: '/w', lane })
  const silentFor = async (minutes: number, name: string): Promise<void> => {
    const { mtimeMs } = await stat(join(dir, name))
    const then = new Date(mtimeMs - minutes * 60_000)
    await utimes(join(dir, name), then, then)
  }
  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'command-queue-'))
    queue = new CommandQueueFiles(dir)
    await queue.setLimit(3)
  })

  it('decides on what stands once another start is done, never on what it saw before', async () => {
    const mine = await add('same')
    await mkdir(join(dir, 'lock'))
    const asked = queue.start(mine.id)
    const other = await add('same')
    await writeFile(join(dir, `${other.id}.json`), JSON.stringify({ ...other, startedAt: 1 }))
    await rmdir(join(dir, 'lock'))
    expect((await asked).started).toBe(false)
  })

  it('gives the place of a command that died to the next one', async () => {
    const first = await add('same')
    expect((await queue.start(first.id)).started).toBe(true)
    const second = await add('same')
    expect((await queue.start(second.id)).started).toBe(false)
    await silentFor(10, `${first.id}.json`)
    expect((await queue.start(second.id)).started).toBe(true)
  })

  it('takes over a lock left by a process that died holding it', async () => {
    const only = await add('a')
    await mkdir(join(dir, 'lock'))
    await silentFor(1, 'lock')
    expect((await queue.start(only.id)).started).toBe(true)
  })

  it('never writes outside its folder for an id from elsewhere', async () => {
    await writeFile(join(dir, '..', 'command-queue-outside.json'), '{}')
    const before = await readdir(dir)
    expect(await queue.stop('../command-queue-outside')).toBe(false)
    expect(await readdir(dir)).toEqual(before)
    expect(await readFile(join(dir, 'settings'), 'utf8')).toBe('{"atOnce":3}')
  })
})
