import type { CommandSpec } from '../discovery/command-spec'
import { CLI_GLOBAL_FLAGS } from '../../shared/cli/cli-argument-boundary'

/** Heavy commands from every chat and terminal on this computer, taking turns. */
export const QUEUE_COMMAND_SPECS: CommandSpec[] = [
  {
    path: ['queue'],
    summary: 'Run a heavy command when this computer has room for it',
    usage: 'ceru queue [--lane <name>] [--max-wait <minutes>] -- <command>',
    allowedFlags: [...CLI_GLOBAL_FLAGS, 'lane', 'max-wait'],
    notes: [
      'With no command it lists the queue.',
      'It waits its turn, then runs the command here, with its own output and exit code.',
      'Two commands in one project folder never run at the same time. --lane names something else that must not overlap, such as a port or a database.',
      '--max-wait gives up after that many minutes without running the command, and exits 75.',
      'A command that uses the queue inside a queued command runs at once.'
    ],
    examples: ['ceru queue -- pnpm test', 'ceru queue --lane postgres --max-wait 10 -- make e2e']
  },
  {
    path: ['queue', 'list'],
    summary: 'See which commands are running and waiting',
    usage: 'ceru queue list [--json]',
    allowedFlags: [...CLI_GLOBAL_FLAGS]
  },
  {
    path: ['queue', 'stop'],
    summary: 'Stop a running command, or take a waiting one out',
    usage: 'ceru queue stop --id <id> [--json]',
    allowedFlags: [...CLI_GLOBAL_FLAGS, 'id']
  },
  {
    path: ['queue', 'limit'],
    summary: 'Choose how many commands may run at once',
    usage: 'ceru queue limit --at-once <number|auto> [--json]',
    allowedFlags: [...CLI_GLOBAL_FLAGS, 'at-once'],
    notes: ['auto goes by how many cores and how much memory this computer has.']
  }
]
