import type { CommandSpec } from '../discovery/command-spec'
import { CLI_GLOBAL_FLAGS as GLOBAL_FLAGS } from '../../shared/cli/cli-argument-boundary'
import { BROWSER_WALKTHROUGH_COMMAND_SPECS } from './browser-walkthrough'
import { withBrowserPageTarget } from './browser-page-target'
import { BROWSER_WAIT_DEFAULT_TIMEOUT_MS } from '../../shared/browser/automation/browser-wait-timeout'

const CAPTURE_HYGIENE_BOOLEANS = ['wait-for-fonts', 'finish-animations']
const CAPTURE_HYGIENE_FLAGS = [...CAPTURE_HYGIENE_BOOLEANS, 'delay-ms']

export const BROWSER_BASIC_COMMAND_SPECS: CommandSpec[] = withBrowserPageTarget([
  {
    path: ['browser', 'identity', 'get'],
    summary: 'Show the browser identity configured on this Ceruden host',
    usage: 'ceru browser identity get [--json]',
    aliases: [['browser', 'identity', 'show']],
    allowedFlags: [...GLOBAL_FLAGS]
  },
  {
    path: ['browser', 'identity', 'set'],
    summary: 'Choose the browser identity for pages this Ceruden host renders',
    usage: 'ceru browser identity set --mode <clean|native> [--reset] [--json]',
    allowedFlags: [...GLOBAL_FLAGS, 'mode', 'reset'],
    booleanFlags: ['reset'],
    notes: ["Pages a paired desktop renders for this host use that desktop's identity."]
  },
  {
    path: ['open-url'],
    summary: 'Open a URL on the paired client that hosts this terminal',
    usage: 'ceruden open-url --url <url> [--worktree <selector>] [--json]',
    allowedFlags: [...GLOBAL_FLAGS, 'url', 'worktree'],
    notes: ['`ceru <http(s) url>` is shorthand, so headless terminals can use ceruden as BROWSER.']
  },
  {
    path: ['snapshot'],
    summary: 'Capture an accessibility snapshot of the active browser tab',
    usage:
      'ceru snapshot [--interactive] [--compact] [--depth <n>] [--selector <css>] [--urls] [--delta | --full] [--worktree <selector>] [--json]',
    allowedFlags: [
      ...GLOBAL_FLAGS,
      'interactive',
      'compact',
      'depth',
      'selector',
      'urls',
      'delta',
      'full',
      'worktree'
    ],
    notes: [
      'Without flags the snapshot is the whole accessibility tree, including page text.',
      'Each page keeps one --delta baseline: a navigation, a large change or different flags return the whole tree again and replace it.'
    ]
  },
  {
    path: ['screenshot'],
    summary: 'Save a viewport screenshot of the active browser tab and print its path',
    usage:
      'ceru screenshot [--format <png|jpeg>] [--if-changed] [--annotate] [--wait-for-fonts] [--finish-animations] [--delay-ms <0..10000>] [--worktree <selector>] [--json]',
    allowedFlags: [
      ...GLOBAL_FLAGS,
      'format',
      'if-changed',
      'annotate',
      ...CAPTURE_HYGIENE_FLAGS,
      'worktree'
    ],
    booleanFlags: CAPTURE_HYGIENE_BOOLEANS,
    notes: [
      "In Ceruden's desktop browser the image is in CSS pixels, so its x/y match page coordinates for `ceru mouse`."
    ]
  },
  {
    path: ['inspect'],
    summary: 'Inspect rendered layout, computed design summary, and candidate visual defects',
    usage:
      'ceru inspect [--selector <css>...] [--max-nodes <n>] [--fail-on-problems] [--worktree <selector>] [--json]',
    allowedFlags: [...GLOBAL_FLAGS, 'selector', 'max-nodes', 'fail-on-problems', 'worktree'],
    repeatableFlags: ['selector'],
    booleanFlags: ['fail-on-problems'],
    notes: [
      'Read-only. Reports off-frame, clipped, and overlap defects as heuristic candidates to confirm visually.',
      'With --fail-on-problems, exits with status 1 when one or more candidate problems are found.'
    ]
  },
  ...BROWSER_WALKTHROUGH_COMMAND_SPECS,
  {
    path: ['click'],
    summary: 'Click a browser element by ref or CSS/XPath selector',
    usage:
      'ceru click (--element <ref|selector> | --selector <css|xpath>) [--worktree <selector>] [--json]',
    allowedFlags: [...GLOBAL_FLAGS, 'element', 'selector', 'worktree'],
    notes: [
      'Dispatches a trusted browser click, including when targeting an element with --selector.'
    ]
  },
  {
    path: ['fill'],
    summary: 'Clear and fill a browser input by ref or CSS/XPath selector',
    usage:
      'ceru fill (--element <ref|selector> | --selector <css|xpath>) (--value <text> | --value-stdin) [--worktree <selector>] [--json]',
    allowedFlags: [...GLOBAL_FLAGS, 'element', 'selector', 'value', 'value-stdin', 'worktree'],
    notes: ['--value-stdin drops one trailing newline and rejects empty input.']
  },
  {
    path: ['type'],
    summary: 'Type text at the current browser focus',
    usage: 'ceru type --input <text> [--worktree <selector>] [--json]',
    allowedFlags: [...GLOBAL_FLAGS, 'input', 'worktree']
  },
  {
    path: ['select'],
    summary: 'Select a dropdown option by ref or CSS/XPath selector',
    usage:
      'ceruden select (--element <ref|selector> | --selector <css|xpath>) --value <value> [--worktree <selector>] [--json]',
    allowedFlags: [...GLOBAL_FLAGS, 'element', 'selector', 'value', 'worktree']
  },
  {
    path: ['scroll'],
    summary: 'Scroll the browser viewport',
    usage:
      'ceruden scroll --direction <up|down> [--amount <pixels>] [--worktree <selector>] [--json]',
    allowedFlags: [...GLOBAL_FLAGS, 'direction', 'amount', 'worktree']
  },
  {
    path: ['goto'],
    summary: 'Navigate the active browser tab to a URL',
    usage: 'ceru goto --url <url> [--worktree <selector>] [--json]',
    allowedFlags: [...GLOBAL_FLAGS, 'url', 'worktree']
  },
  {
    path: ['back'],
    summary: 'Navigate back in browser history',
    usage: 'ceruden back [--worktree <selector>] [--json]',
    allowedFlags: [...GLOBAL_FLAGS, 'worktree']
  },
  {
    path: ['reload'],
    summary: 'Reload the active browser tab',
    usage: 'ceruden reload [--worktree <selector>] [--json]',
    allowedFlags: [...GLOBAL_FLAGS, 'worktree']
  },
  {
    path: ['eval'],
    summary: 'Evaluate JavaScript in the browser page context',
    usage: 'ceru eval --expression <js> [--worktree <selector>] [--json]',
    allowedFlags: [...GLOBAL_FLAGS, 'expression', 'worktree']
  },
  {
    path: ['wait'],
    summary: 'Wait for element, text, URL, load state, JS condition, or timeout',
    usage:
      'ceru wait [--selector <sel>] [--timeout <ms>] [--text <text>] [--url <pattern>] [--load <state>] [--fn <js>] [--state <hidden|visible>] [--worktree <selector>] [--json]',
    allowedFlags: [
      ...GLOBAL_FLAGS,
      'selector',
      'timeout',
      'text',
      'url',
      'load',
      'fn',
      'state',
      'worktree'
    ],
    notes: [
      `With a condition, --timeout is how long to wait for it (default ${BROWSER_WAIT_DEFAULT_TIMEOUT_MS} ms). Without one, --timeout is a plain pause.`
    ]
  },
  {
    path: ['check'],
    summary: 'Check a checkbox/radio by ref or CSS/XPath selector',
    usage:
      'ceruden check (--element <ref|selector> | --selector <css|xpath>) [--worktree <selector>] [--json]',
    allowedFlags: [...GLOBAL_FLAGS, 'element', 'selector', 'worktree']
  },
  {
    path: ['uncheck'],
    summary: 'Uncheck a checkbox/radio by ref or CSS/XPath selector',
    usage:
      'ceruden uncheck (--element <ref|selector> | --selector <css|xpath>) [--worktree <selector>] [--json]',
    allowedFlags: [...GLOBAL_FLAGS, 'element', 'selector', 'worktree']
  },
  {
    path: ['focus'],
    summary: 'Focus a browser element by ref or CSS/XPath selector',
    usage:
      'ceruden focus (--element <ref|selector> | --selector <css|xpath>) [--worktree <selector>] [--json]',
    allowedFlags: [...GLOBAL_FLAGS, 'element', 'selector', 'worktree']
  },
  {
    path: ['clear'],
    summary: 'Clear an input element by ref or CSS/XPath selector',
    usage:
      'ceruden clear (--element <ref|selector> | --selector <css|xpath>) [--worktree <selector>] [--json]',
    allowedFlags: [...GLOBAL_FLAGS, 'element', 'selector', 'worktree']
  },
  {
    path: ['select-all'],
    summary: 'Select all text in an input by ref or CSS/XPath selector',
    usage:
      'ceruden select-all (--element <ref|selector> | --selector <css|xpath>) [--worktree <selector>] [--json]',
    allowedFlags: [...GLOBAL_FLAGS, 'element', 'selector', 'worktree']
  },
  {
    path: ['keypress'],
    summary: 'Press a key (Enter, Tab, Escape, ArrowDown, etc.)',
    usage: 'ceru keypress --key <name> [--worktree <selector>] [--json]',
    allowedFlags: [...GLOBAL_FLAGS, 'key', 'worktree']
  },
  {
    path: ['pdf'],
    summary: 'Save the active browser tab as a PDF and print its path',
    usage: 'ceruden pdf [--worktree <selector>] [--json]',
    allowedFlags: [...GLOBAL_FLAGS, 'worktree']
  },
  {
    path: ['full-screenshot'],
    summary: 'Save a full-page screenshot (beyond viewport) and print its path',
    usage:
      'ceruden full-screenshot [--format <png|jpeg>] [--wait-for-fonts] [--finish-animations] [--delay-ms <0..10000>] [--worktree <selector>] [--json]',
    allowedFlags: [...GLOBAL_FLAGS, 'format', ...CAPTURE_HYGIENE_FLAGS, 'worktree'],
    booleanFlags: CAPTURE_HYGIENE_BOOLEANS
  },
  {
    path: ['hover'],
    summary: 'Hover over a browser element by ref or CSS/XPath selector',
    usage:
      'ceruden hover (--element <ref|selector> | --selector <css|xpath>) [--worktree <selector>] [--json]',
    allowedFlags: [...GLOBAL_FLAGS, 'element', 'selector', 'worktree']
  },
  {
    path: ['drag'],
    summary: 'Drag from one element to another',
    usage:
      'ceruden drag --from <ref|selector> --to <ref|selector> [--worktree <selector>] [--json]',
    allowedFlags: [...GLOBAL_FLAGS, 'from', 'to', 'worktree']
  },
  {
    path: ['upload'],
    summary: 'Upload files to a file input, or to the one a picker button opens',
    usage:
      'ceruden upload (--element <ref|selector> | --selector <css|xpath>) --files <path,...> [--worktree <selector>] [--json]',
    allowedFlags: [...GLOBAL_FLAGS, 'element', 'selector', 'files', 'worktree']
  },
  {
    path: ['tab', 'list'],
    summary: 'List open browser tabs',
    usage: 'ceru tab list [--worktree <selector|all>] [--show-profile] [--json]',
    allowedFlags: [...GLOBAL_FLAGS, 'worktree', 'show-profile'],
    notes: [
      'Without --worktree, lists the current worktree, or every worktree when none resolves. Pass --worktree all to list every worktree.'
    ]
  },
  {
    path: ['tab', 'show'],
    summary: 'Show one browser tab by page id',
    usage: 'ceru tab show --page <id> [--worktree <selector>] [--json]',
    allowedFlags: [...GLOBAL_FLAGS, 'page', 'worktree']
  },
  {
    path: ['tab', 'annotations'],
    summary: "Show the notes the user left on a browser tab and hasn't sent yet",
    usage: 'ceru tab annotations [--page <id>] [--worktree <selector>] [--json]',
    allowedFlags: [...GLOBAL_FLAGS, 'page', 'worktree']
  },
  {
    path: ['tab', 'current'],
    summary: 'Show the current browser tab',
    usage: 'ceru tab current [--worktree <selector|all>] [--json]',
    allowedFlags: [...GLOBAL_FLAGS, 'worktree']
  },
  {
    path: ['tab', 'switch'],
    summary: 'Switch the active browser tab',
    usage: 'ceru tab switch (--index <n> | --page <id>) [--worktree <selector>] [--focus] [--json]',
    allowedFlags: [...GLOBAL_FLAGS, 'index', 'page', 'worktree', 'focus']
  },
  {
    path: ['tab', 'create'],
    summary: 'Create a new browser tab in the current worktree',
    usage:
      'ceru tab create [--url <url>] [--worktree <selector>] [--profile <id>] [--split <right|left|down|up>] [--headless] [--focus] [--json]',
    allowedFlags: [...GLOBAL_FLAGS, 'url', 'worktree', 'profile', 'split', 'headless', 'focus'],
    booleanFlags: ['headless'],
    notes: [
      "The tab opens behind the visible one; --focus shows it in its worktree without switching worktrees. On a Linux server, WSL or SSH host, the tab opens on the Ceruden desktop that shows that host's tabs, and the command fails when none can. --headless opens it in the host's own headless browser instead, which no desktop or phone shows."
    ]
  },
  {
    path: ['tab', 'close'],
    destructive: true,
    summary: 'Close a browser tab',
    usage: 'ceru tab close [--index <n>] [--worktree <selector>] [--json]',
    allowedFlags: [...GLOBAL_FLAGS, 'index', 'worktree']
  },
  {
    path: ['exec'],
    summary: 'Run any agent-browser command against the active browser tab',
    usage: 'ceru exec --command "<agent-browser command>" [--worktree <selector>] [--json]',
    allowedFlags: [...GLOBAL_FLAGS, 'command', 'worktree']
  }
])
