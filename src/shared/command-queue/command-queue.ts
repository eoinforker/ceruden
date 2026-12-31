// Whose turn it is to run a heavy command on this computer.

export type QueuedCommand = {
  id: string
  pid: number
  command: string
  folder: string
  /** Commands in one lane never run at the same time; a project folder is one by default. */
  lane: string
  queuedAt: number
  startedAt?: number
}

export type CommandQueueView = {
  running: QueuedCommand[]
  waiting: QueuedCommand[]
  /** How many may run at once, and whether someone chose that number. */
  atOnce: number
  chosen: boolean
}

export const MAX_AT_ONCE = 16

/** In the environment of a queued command, so what it runs in turn never waits for it. */
export const QUEUED_COMMAND_ENV = 'CERUDEN_QUEUED_COMMAND'

const GIB = 1024 ** 3

/** A test run or build is worth about four cores and 8 GB. */
export function commandsAtOnce(cores: number, memoryBytes: number): number {
  const fits = Math.min(Math.floor(cores / 4), Math.round(memoryBytes / GIB / 8))
  return Math.min(4, Math.max(1, fits))
}

const inOrder = (left: QueuedCommand, right: QueuedCommand): number =>
  left.queuedAt - right.queuedAt || (left.id < right.id ? -1 : 1)

export function queueView(
  commands: readonly QueuedCommand[]
): Pick<CommandQueueView, 'running' | 'waiting'> {
  const sorted = commands.toSorted(inOrder)
  return {
    running: sorted.filter((command) => command.startedAt !== undefined),
    waiting: sorted.filter((command) => command.startedAt === undefined)
  }
}

/** First come, first served, except that one held up only by its lane lets others past. */
export function mayStart(commands: readonly QueuedCommand[], id: string, atOnce: number): boolean {
  const { running, waiting } = queueView(commands)
  const busy = new Set(running.map(({ lane }) => lane))
  let free = atOnce - running.length
  for (const command of waiting) {
    if (free <= 0) {
      return false
    }
    if (busy.has(command.lane)) {
      continue
    }
    if (command.id === id) {
      return true
    }
    busy.add(command.lane)
    free -= 1
  }
  return false
}

/** The command someone is waiting on: the one in its lane, or else the oldest running. */
export function waitingOn(commands: readonly QueuedCommand[], id: string): QueuedCommand | null {
  const { running, waiting } = queueView(commands)
  const mine = commands.find((command) => command.id === id)
  const ahead = waiting.slice(
    0,
    waiting.findIndex((command) => command.id === id)
  )
  return (
    [...running, ...ahead].find(({ lane }) => lane === mine?.lane) ?? running[0] ?? ahead[0] ?? null
  )
}
