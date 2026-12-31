// `ceru queue list | stop | limit`. They read the queue's own files, so they work with Ceruden closed.
import {
  MAX_AT_ONCE,
  type CommandQueueView,
  type QueuedCommand
} from '../../shared/command-queue/command-queue'
import { CommandQueueFiles } from '../../shared/command-queue/command-queue-files'
import { getRequiredStringFlag } from '../arguments/flags'
import type { CommandHandler } from '../dispatch/dispatch'
import { RuntimeClientError } from '../runtime/connection/types'

const minutesSince = (at: number): number => Math.max(0, Math.floor((Date.now() - at) / 60_000))

function row(command: QueuedCommand): string {
  const state =
    command.startedAt === undefined
      ? `waiting ${minutesSince(command.queuedAt)} min`
      : `running ${minutesSince(command.startedAt)} min`
  const text = `${command.id}  ${state}  ${command.command}\n  in ${command.folder}`
  return command.folder.startsWith(command.lane) ? text : `${text}  lane: ${command.lane}`
}

function formatQueue({ running, waiting, atOnce, chosen }: CommandQueueView): string {
  const limit = `Up to ${atOnce} at once${chosen ? '' : ', picked for this computer'}.`
  const rows = [...running, ...waiting].map(row)
  return [...(rows.length > 0 ? rows : ['Nothing is running or waiting.']), limit].join('\n')
}

const print = (json: boolean, result: unknown, text: string): void =>
  void process.stdout.write(`${json ? JSON.stringify({ ok: true, result }) : text}\n`)

async function printQueue(json: boolean): Promise<void> {
  const view = await new CommandQueueFiles().view()
  print(json, view, formatQueue(view))
}

export const QUEUE_HANDLERS: Record<string, CommandHandler> = {
  queue: async ({ flags, json }) => {
    if (flags.has('lane') || flags.has('max-wait')) {
      throw new RuntimeClientError('invalid_argument', 'Write the command to run after --')
    }
    await printQueue(json)
  },
  'queue list': ({ json }) => printQueue(json),
  'queue stop': async ({ flags, json }) => {
    const stopped = await new CommandQueueFiles().stop(getRequiredStringFlag(flags, 'id'))
    if (!stopped) {
      process.exitCode = 1
    }
    print(json, { stopped }, stopped ? 'Stopping it.' : 'Nothing in the queue has that id.')
  },
  'queue limit': async ({ flags, json }) => {
    const wanted = getRequiredStringFlag(flags, 'at-once')
    const atOnce = wanted === 'auto' ? null : Number(wanted)
    if (atOnce !== null && !(Number.isInteger(atOnce) && atOnce >= 1 && atOnce <= MAX_AT_ONCE)) {
      throw new RuntimeClientError(
        'invalid_argument',
        `--at-once takes a number from 1 to ${MAX_AT_ONCE}, or auto`
      )
    }
    const queue = new CommandQueueFiles()
    await queue.setLimit(atOnce)
    const view = await queue.view()
    print(json, view, formatQueue(view))
  }
}
