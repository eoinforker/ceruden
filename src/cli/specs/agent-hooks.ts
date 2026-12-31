import type { CommandSpec } from '../discovery/command-spec'
import { CLI_GLOBAL_FLAGS as GLOBAL_FLAGS } from '../../shared/cli/cli-argument-boundary'
import { LOCAL_COMMAND_FLAGS } from '../arguments/args'

export const AGENT_HOOK_COMMAND_SPECS: CommandSpec[] = [
  {
    path: ['agent', 'hooks', 'prepare-codex'],
    summary: "Prepare a WSL pane's Ceruden-managed Codex home before a shell launch",
    usage: 'ceru agent hooks prepare-codex',
    allowedFlags: [...LOCAL_COMMAND_FLAGS]
  },
  {
    path: ['agent', 'hooks', 'status'],
    summary: 'Show whether Ceruden-managed agent status hooks are enabled locally and on SSH hosts',
    usage: 'ceru agent hooks status [--environment <name>] [--json]',
    allowedFlags: [...GLOBAL_FLAGS],
    examples: [
      'ceru agent hooks status',
      'ceru agent hooks status --environment my-ssh-host',
      'ceru agent hooks status --json'
    ]
  },
  {
    path: ['agent', 'hooks', 'off'],
    summary: 'Disable Ceruden-managed agent status hooks and remove local hook entries',
    usage: 'ceru agent hooks off [--json]',
    allowedFlags: [...LOCAL_COMMAND_FLAGS],
    examples: ['ceru agent hooks off']
  },
  {
    path: ['agent', 'hooks', 'on'],
    summary: 'Enable Ceruden-managed agent status hooks',
    usage: 'ceru agent hooks on [--json]',
    allowedFlags: [...LOCAL_COMMAND_FLAGS],
    examples: ['ceru agent hooks on']
  }
]
