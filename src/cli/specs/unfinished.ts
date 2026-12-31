import type { CommandSpec } from '../discovery/command-spec'
import { CLI_GLOBAL_FLAGS } from '../../shared/cli/cli-argument-boundary'

export const UNFINISHED_COMMAND_SPECS: CommandSpec[] = [
  {
    path: ['unfinished'],
    summary: 'See work that chats left behind after they closed or went quiet',
    usage: 'ceru unfinished [--json]',
    allowedFlags: [...CLI_GLOBAL_FLAGS],
    notes: [
      'Lists replies that stopped or failed, questions nobody answered, and uncommitted or unpushed work in workspaces with no open chat.',
      'Covers the last 30 days. It only reads.'
    ],
    examples: ['ceru unfinished', 'ceru unfinished --json']
  }
]
