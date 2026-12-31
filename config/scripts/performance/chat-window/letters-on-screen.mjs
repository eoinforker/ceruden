// Reads letters straight off the Mac's screen, so letters the recording never delivered can be told from letters never drawn.
import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'

const LETTERS = 'quickfoxjump'
const REST_MS = 2000
const DRAWN_WITHIN_MS = 300
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

/** Types one letter after each rest and counts those the next picture of the screen shows. */
export async function lettersOnScreen({ helper, pid, box, out }) {
  mkdirSync(out, { recursive: true })
  const act = (...args) =>
    JSON.parse(execFileSync(helper, args.map(String), { encoding: 'utf8' }).trim() || '{}')
  const { frame } = act('window', '--pid', pid, '--size', '1180x780', '--front')
  const [x, y, w, h] = box.split(',').map(Number)
  const place = `${frame.x + x},${frame.y + y},${w},${h}`
  const picture = (name) => {
    const file = path.join(out, `${name}.bmp`)
    execFileSync('screencapture', ['-x', '-t', 'bmp', '-R', place, file])
    return readFileSync(file)
  }
  const rows = []
  for (const [at, letter] of [...LETTERS].entries()) {
    await sleep(REST_MS)
    const before = picture('before')
    act('keys', '--pid', pid, '--combo', letter)
    const typed = Date.now()
    await sleep(DRAWN_WITHIN_MS)
    const after = picture(`letter-${String(at + 1).padStart(2, '0')}`)
    rows.push({ letter, columns: changedColumns(before, after), readAfterMs: Date.now() - typed })
  }
  for (const combo of ['cmd+a', 'delete']) {
    act('keys', '--pid', pid, '--combo', combo)
  }
  const shown = rows.filter(({ columns }) => columns > 3).length
  const found = { typed: rows.length, shown, rows }
  writeFileSync(path.join(out, 'letters.json'), `${JSON.stringify(found, null, 2)}\n`)
  return found
}

/** How many columns of two same-sized uncompressed pictures differ: a blinking caret is 1 or 2 wide, a letter more. */
export function changedColumns(before, after) {
  const start = before.readUInt32LE(10)
  const width = before.readInt32LE(18)
  const height = Math.abs(before.readInt32LE(22))
  const pixel = before.readUInt16LE(28) / 8
  if (after.readInt32LE(18) !== width || Math.abs(after.readInt32LE(22)) !== height) {
    throw new Error('the two pictures differ in size')
  }
  const row = Math.ceil((width * pixel) / 4) * 4
  let columns = 0
  for (let x = 0; x < width; x += 1) {
    for (let y = 0; y < height; y += 1) {
      const at = start + y * row + x * pixel
      if ([0, 1, 2].some((part) => Math.abs(before[at + part] - after[at + part]) > 24)) {
        columns += 1
        break
      }
    }
  }
  return columns
}
