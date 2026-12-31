import type { CommandSpec } from '../discovery/command-spec'
import { CLI_GLOBAL_FLAGS as GLOBAL_FLAGS } from '../../shared/cli/cli-argument-boundary'

export const BROWSER_FRAMES_COMMAND_SPEC: CommandSpec = {
  path: ['frames'],
  summary: 'Step through page animations and save the moments as one picture',
  usage:
    'ceru frames [--reload | --click <css> | --hover <css>] [--selector <css>] [--count <2..16>] [--duration-ms <n>] [--worktree <selector>] [--json]',
  allowedFlags: [
    ...GLOBAL_FLAGS,
    'reload',
    'click',
    'hover',
    'selector',
    'count',
    'duration-ms',
    'worktree'
  ],
  booleanFlags: ['reload'],
  notes: [
    'Use --reload for motion that plays as the page opens, --click or --hover for motion a person starts. With none of them it steps what is moving now.',
    '--selector crops the picture to one element and lists only the motion inside it.',
    'Pictures read left to right, top to bottom. More than four are rounded up to full rows of four.',
    'Steps CSS animations, CSS transitions and the Web Animations API. Motion a script draws itself, such as canvas, cannot be stepped.'
  ]
}
