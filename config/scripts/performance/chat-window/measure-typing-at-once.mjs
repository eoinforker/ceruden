#!/usr/bin/env node
// Opens the installed app on a throwaway Mac again and again and types at once, and fails if a word ever goes missing.
import { execFile, execFileSync, spawnSync } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import path from 'node:path'
import { promisify } from 'node:util'

const [app, helper, out, times = '12', watcher] = process.argv.slice(2)
const run = promisify(execFile)
/** "Set up later", on the welcome a throwaway Mac gets. */
const LATER_BUTTON = '525,640'
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const found = (...by) => spawnSync('pgrep', by, { encoding: 'utf8' }).stdout.trim()
const windowPid = () => found('-x', 'ceruden-chat-window')

function inFront() {
  const front = execFileSync('lsappinfo', ['front'], { encoding: 'utf8' }).trim()
  const info = execFileSync('lsappinfo', ['info', '-only', 'pid,name', front], { encoding: 'utf8' })
  const [pid] = /\d+/.exec(info) ?? []
  return pid && pid === windowPid() ? 'Ceruden' : (/Name"="([^"]*)/.exec(info)?.[1] ?? 'nothing')
}

async function typed(at) {
  const args = ['echo', '--pid', '0', '--region', '370,640,700,36', '--probe', 'ademarkqz']
  const open = JSON.stringify([{ kind: 'open', appPath: app }])
  args.push('--interval-ms', '30', '--timeout-s', '10', '--triggers', open)
  args.push('--frames', path.join(out, `frames-${at}.json`))
  try {
    const { stdout } = await run(helper, args, { encoding: 'utf8' })
    return { ms: JSON.parse(stdout.trim().split('\n').at(-1)).ready_ms }
  } catch (error) {
    return { error: String(error.stdout || error).slice(0, 300) }
  }
}

async function quit() {
  if (windowPid()) {
    process.kill(Number(windowPid()), 'SIGTERM')
  }
  for (let at = 0; at < 100 && found('-f', 'MacOS/Ceruden .*--behind-fast-window'); at += 1) {
    await sleep(100)
  }
  await sleep(700)
}

mkdirSync(out, { recursive: true })
execFileSync('open', ['-a', app])
await sleep(20_000)
await run(helper, ['click', '--pid', windowPid(), '--at', LATER_BUTTON, '--count', '1'])
await sleep(3000)
await quit()

let missed = 0
for (let at = 1; at <= Number(times); at += 1) {
  const from = Date.now()
  let answer
  const watched = watcher && run(watcher, ['com.ceruden.app', '6'], { encoding: 'utf8' })
  void typed(at).then((result) => (answer = result))
  const seen = []
  let last = inFront()
  while (!answer) {
    const front = inFront()
    if (front !== last) {
      seen.push(`${front} in front at ${Date.now() - from} ms`)
      last = front
    }
    await sleep(20)
  }
  if (answer.error) {
    throw new Error(`The typing helper failed: ${answer.error}`)
  }
  console.log(
    `${at}: typed ${answer.ms === null ? 'NEVER SEEN' : `${Math.round(answer.ms)} ms`}; ${seen.join(', ')}`
  )
  if (watched) {
    console.log(`   ${(await watched).stdout.trim().replaceAll('\n', ' | ')}`)
  }
  if (answer.ms === null) {
    missed += 1
    execFileSync('screencapture', ['-x', path.join(out, `missed-${at}.png`)])
  }
  await sleep(2000)
  await quit()
}
console.log(`Typing was seen ${Number(times) - missed} of ${times} times`)
process.exitCode = missed ? 1 : 0
