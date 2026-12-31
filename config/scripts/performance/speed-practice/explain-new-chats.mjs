// Times typing the way the suite does, from outside, while the window records itself from inside.
// TextEdit is timed too: what it needs on this Mac is the Mac's share, not the app's.
import { execFile, execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { promisify } from 'node:util'

const HELPER = path.resolve('bench/native/bin/ademark-native')
const PROFILE = path.resolve('bench/adapters/profiles/ceruden.json')
const REPEATS = 3
const run = promisify(execFile)
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

export async function explainNewChats(send, out, pid) {
  const { composerRect } = JSON.parse(readFileSync(PROFILE, 'utf8')).calibration
  const times = []
  for (const [name, combo] of [
    ['same-chat', 'cmd+a'],
    ['new-chat', 'cmd+alt+t']
  ]) {
    for (let count = 0; count < REPEATS; count++) {
      await sleep(3000)
      await send('Profiler.start')
      await send('Runtime.evaluate', { expression: `(${watchWindow.toString()})()` })
      const outside = await typeFromOutside(out, `${name}-${count}`, pid, combo, composerRect)
      const { profile } = await send('Profiler.stop')
      writeFileSync(path.join(out, `${name}-${count}.cpuprofile`), JSON.stringify(profile))
      const { result } = await send('Runtime.evaluate', {
        expression: 'JSON.stringify(window.windowSeen)',
        returnByValue: true
      })
      times.push({ name, count, outside, inside: JSON.parse(result.value) })
    }
  }
  const textEdit = await openTextEdit()
  const wholeWindow = { x: 0, y: 30, w: 800, h: 500 }
  for (let count = 0; count < REPEATS; count++) {
    await sleep(3000)
    const name = `textedit-${count}`
    times.push({ name, outside: await typeFromOutside(out, name, textEdit, 'cmd+a', wholeWindow) })
  }
  process.kill(textEdit)
  writeFileSync(path.join(out, 'new-chat.json'), JSON.stringify(times, null, 1))
}

async function typeFromOutside(out, name, pid, combo, { x, y, w, h }) {
  const args = {
    '--pid': pid,
    '--triggers': JSON.stringify([{ kind: 'keys', combo }]),
    '--region': [x, y, w, h].join(','),
    '--probe': 'ademarkqz',
    '--interval-ms': 50,
    '--timeout-s': 15,
    '--frames': path.join(out, `${name}-frames.json`)
  }
  const { stdout } = await run(HELPER, ['echo', ...Object.entries(args).flat().map(String)]).catch(
    (error) => ({ stdout: JSON.stringify({ failed: String(error.stderr || error).slice(0, 300) }) })
  )
  return JSON.parse(stdout)
}

async function openTextEdit() {
  const file = path.join(process.env.RUNNER_TEMP ?? '/tmp', 'typing-control.txt')
  writeFileSync(file, '')
  execFileSync('open', ['-a', 'TextEdit', file])
  await sleep(4000)
  const pid = Number(execFileSync('pgrep', ['-x', 'TextEdit'], { encoding: 'utf8' }).trim())
  execFileSync(HELPER, ['window', '--pid', String(pid), '--size', '800x600', '--front'])
  return pid
}

/** When keys arrive, when the page holds their letters, and every frame that came late. */
function watchWindow() {
  const seen = (window.windowSeen = { keys: [], letters: [], late: [] })
  let last = Date.now()
  let count = null
  const onKey = (event) => seen.keys.push([Date.now(), event.key])
  document.addEventListener('keydown', onKey, true)
  const frame = () => {
    const now = Date.now()
    if (now - last > 50) {
      seen.late.push([last, now - last])
    }
    last = now
    const box = document.activeElement?.closest('textarea,[contenteditable=true]')
    const letters = box ? (box.value ?? box.innerText).trim().length : -1
    if (letters !== count) {
      count = letters
      seen.letters.push([now, letters])
    }
    if (window.windowSeen === seen) {
      requestAnimationFrame(frame)
    } else {
      document.removeEventListener('keydown', onKey, true)
    }
  }
  frame()
}
