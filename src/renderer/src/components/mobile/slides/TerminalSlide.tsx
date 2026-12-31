import {
  ChevronLeft,
  ClipboardPaste,
  Ellipsis,
  History,
  Keyboard,
  Mic,
  SquareTerminal
} from 'lucide-react'

// Mock terminal session: the phone shows what the computer sends as-is, so names, terminal output
// and key caps stay in English on purpose. Do not translate them or route them through t().
const WORKSPACE = 'fix-auth-redirect'
const PROJECT = 'shop-app'
const TRANSCRIPT = {
  user: 'dev@mac',
  cwd: 'shop-app/fix-auth-redirect',
  command: 'claude',
  readTool: 'Read',
  editTool: 'Edit',
  bashTool: 'Bash',
  editedFile: 'src/auth/redirect.ts',
  readOutput: '⎿ Read 84 lines',
  editOutput: '⎿ Updated 6 lines',
  testCommand: 'pnpm test auth',
  pass: 'PASS',
  firstTest: 'src/auth/redirect.test.ts',
  secondTest: 'src/auth/session.test.ts',
  testSummary: '14 passed (1.8s)',
  // One paragraph so it wraps at the frame width, like the agent's own output does.
  reply:
    'Signing in now takes you back to the page you came from. The tests pass. Should I open a pull request?'
}
const KEYS = ['Ctrl', 'Esc', 'Tab']

export function TerminalSlide(): React.JSX.Element {
  return (
    <div className="mp-device-screen">
      <div className="mp-page-topbar">
        <ChevronLeft />
        <div className="mp-page-heading">
          <div className="mp-page-title">
            <SquareTerminal />
            <span>{WORKSPACE}</span>
          </div>
          <div className="mp-page-subtitle">{PROJECT}</div>
        </div>
        <Ellipsis />
      </div>

      <div className="mp-terminal">
        <span className="mp-term-line">
          <span className="mp-term-prompt">{TRANSCRIPT.user}</span>{' '}
          <span className="mp-term-dim">{TRANSCRIPT.cwd}</span>{' '}
          <span className="mp-term-prompt">$</span>{' '}
          <span className="mp-term-cmd">{TRANSCRIPT.command}</span>
        </span>
        <span className="mp-term-line" />
        <ToolCall name={TRANSCRIPT.readTool} target={TRANSCRIPT.editedFile} />
        <span className="mp-term-line">
          {'  '}
          <span className="mp-term-comment">{TRANSCRIPT.readOutput}</span>
        </span>
        <span className="mp-term-line" />
        <ToolCall name={TRANSCRIPT.editTool} target={TRANSCRIPT.editedFile} />
        <span className="mp-term-line">
          {'  '}
          <span className="mp-term-comment">{TRANSCRIPT.editOutput}</span>
        </span>
        <span className="mp-term-line" />
        <ToolCall name={TRANSCRIPT.bashTool} target={TRANSCRIPT.testCommand} />
        <span className="mp-term-line">
          {'  '}
          <span className="mp-term-comment">⎿ </span>
          <span className="mp-term-ok">{TRANSCRIPT.pass}</span>
          <span className="mp-term-comment"> {TRANSCRIPT.firstTest}</span>
        </span>
        <span className="mp-term-line">
          {'    '}
          <span className="mp-term-ok">{TRANSCRIPT.pass}</span>
          <span className="mp-term-comment"> {TRANSCRIPT.secondTest}</span>
        </span>
        <span className="mp-term-line">
          {'    '}
          <span className="mp-term-comment">{TRANSCRIPT.testSummary}</span>
        </span>
        <span className="mp-term-line" />
        <span className="mp-term-line">
          <span className="mp-term-mid">{TRANSCRIPT.reply}</span>
        </span>
        <span className="mp-term-line" />
        <span className="mp-term-line">
          <span className="mp-term-prompt">›</span> <span className="mp-term-cursor" />
        </span>
      </div>

      <div className="mp-key-bar">
        {KEYS.map((key) => (
          <span key={key}>{key}</span>
        ))}
        <ClipboardPaste />
        <History />
        <Mic />
        <Keyboard />
      </div>
    </div>
  )
}

function ToolCall({ name, target }: { name: string; target: string }): React.JSX.Element {
  return (
    <span className="mp-term-line">
      <span className="mp-term-tool">●</span> <span className="mp-term-mid">{name}</span>{' '}
      <span className="mp-term-dim">{target}</span>
    </span>
  )
}
