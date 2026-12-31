import { RuntimeClientError } from '../runtime/connection/types'

export type QueueRunOptions = {
  command: readonly string[]
  lane: string | null
  maxWaitMs: number | null
}

const LANE_MAX = 200

/** `[--lane <name>] [--max-wait <minutes>] -- <command>...`, everything after `--` left as written. */
export function queueRunOptions(argv: readonly string[]): QueueRunOptions {
  const split = argv.indexOf('--')
  const command = argv.slice(split + 1)
  const flags = new Map<string, string>()
  for (const words = argv.slice(0, split); words.length > 0;) {
    const word = words.shift() ?? ''
    const [name, ...inline] = word.split('=')
    const value = inline.length > 0 ? inline.join('=') : words.shift()
    if ((name !== '--lane' && name !== '--max-wait') || !value?.trim()) {
      throw new RuntimeClientError(
        'invalid_argument',
        'Use ceru queue [--lane <name>] [--max-wait <minutes>] -- <command>'
      )
    }
    flags.set(name, value.trim())
  }
  if (!command[0]) {
    throw new RuntimeClientError('invalid_argument', 'Write the command to run after --')
  }
  const minutes = flags.get('--max-wait')
  if (minutes !== undefined && !(Number(minutes) >= 0)) {
    throw new RuntimeClientError('invalid_argument', '--max-wait takes minutes, such as 10')
  }
  return {
    command,
    lane: flags.get('--lane')?.slice(0, LANE_MAX) ?? null,
    maxWaitMs: minutes === undefined ? null : Number(minutes) * 60_000
  }
}
