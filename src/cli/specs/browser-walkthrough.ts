import type { CommandSpec } from '../discovery/command-spec'
import { CLI_GLOBAL_FLAGS as GLOBAL_FLAGS } from '../../shared/cli/cli-argument-boundary'
import { BROWSER_FRAMES_COMMAND_SPEC } from './browser-frames'

/** Ways to show how a page behaves, not just how it looks. */
export const BROWSER_WALKTHROUGH_COMMAND_SPECS: CommandSpec[] = [
  BROWSER_FRAMES_COMMAND_SPEC,
  {
    path: ['walkthrough', 'start'],
    summary: 'Start a walkthrough: pictures of a page being checked, step by step',
    usage: 'ceru walkthrough start --title <text> [--json]',
    allowedFlags: [...GLOBAL_FLAGS, 'title'],
    notes: ['Prints the id the other walkthrough commands take.']
  },
  {
    path: ['walkthrough', 'step'],
    summary: 'Add the page as it looks now to a walkthrough',
    usage:
      'ceru walkthrough step --id <id> --text <text> [--passed | --failed] [--note <text>] [--element <ref|selector> | --selector <css|xpath>] [--worktree <selector>] [--json]',
    allowedFlags: [
      ...GLOBAL_FLAGS,
      'id',
      'text',
      'passed',
      'failed',
      'note',
      'element',
      'selector',
      'worktree'
    ],
    booleanFlags: ['passed', 'failed'],
    notes: [
      'Do the thing first, check it worked, then add the step.',
      'Use --passed or --failed only for something you checked. A step without either is just part of the way there.',
      '--element or --selector shows the pointer moving to that part of the page.'
    ]
  },
  {
    path: ['walkthrough', 'finish'],
    summary: 'Save a walkthrough as a page anyone can play',
    usage: 'ceru walkthrough finish --id <id> [--out <file.html>] [--json]',
    allowedFlags: [...GLOBAL_FLAGS, 'id', 'out'],
    notes: [
      'In a Ceruden chat it prints the line that shows the walkthrough in your reply.',
      '--out saves one file with the pictures inside it, to send to someone or add to a pull request.'
    ]
  }
]
