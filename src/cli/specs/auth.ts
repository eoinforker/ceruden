import type { CommandSpec } from '../discovery/command-spec'
import { CLI_GLOBAL_FLAGS as GLOBAL_FLAGS } from '../../shared/cli/cli-argument-boundary'

// Separate from `ceru account` (agent accounts): this is the host's own Ceruden account.
export const AUTH_COMMAND_SPECS: CommandSpec[] = [
  {
    path: ['auth', 'login'],
    summary: "Sign this host's Ceruden in to your Ceruden account",
    usage: 'ceru auth login [--org <id|name>] [--switch] [--json]',
    allowedFlags: [...GLOBAL_FLAGS, 'org', 'switch'],
    notes: [
      'Prints a link to open in any browser, and a code. Sign in there, check the page shows the same code, and approve; nothing is pasted back.',
      'The running Ceruden on this host keeps the sign-in; this command never writes it. Start Ceruden on this host first.',
      '--switch replaces an account that is already signed in. --org picks the organization when you belong to more than one.'
    ],
    examples: ['ceru auth login', 'ceru auth login --org Acme', 'ceru auth login --switch']
  },
  {
    path: ['auth', 'status'],
    summary: "Show which Ceruden account this host's Ceruden is signed in to",
    usage: 'ceru auth status [--json]',
    allowedFlags: [...GLOBAL_FLAGS],
    notes: ['Exits 0 when signed in and 1 otherwise.'],
    examples: ['ceru auth status']
  },
  {
    path: ['auth', 'logout'],
    summary: "Sign this host's Ceruden out of its Ceruden account",
    usage: 'ceru auth logout [--json]',
    allowedFlags: [...GLOBAL_FLAGS],
    examples: ['ceru auth logout']
  }
]
