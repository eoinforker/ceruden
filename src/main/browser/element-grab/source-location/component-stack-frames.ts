export type ComponentStackFrame = { url: string; line: number; column: number; method: string }

const FRAME = /^\s*at (?:(.*?) \()?(.+?):(\d+):(\d+)\)?$/
const REACT_BOTTOM = /react[-_]stack[-_]bottom[-_]frame/

/** The frames that created an element, nearest first: React's own factory on top and renderer below are cut. */
export function parseComponentStack(stack: string): ComponentStackFrame[] {
  const frames: ComponentStackFrame[] = []
  const lines = stack.split('\n').filter((line) => /^\s*at /.test(line))
  for (const line of lines.slice(1)) {
    if (REACT_BOTTOM.test(line)) {
      break
    }
    const match = FRAME.exec(line)
    if (match) {
      frames.push({
        method: match[1] ?? '',
        url: match[2]!,
        line: Number(match[3]),
        column: Number(match[4])
      })
    }
  }
  return frames
}
