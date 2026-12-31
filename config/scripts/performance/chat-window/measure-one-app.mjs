#!/usr/bin/env node
// Opens the one-app test build on a throwaway Mac as people would, and writes how fast it is and what stays running.
import { execFile, execFileSync } from 'node:child_process'
import { mkdirSync, unlinkSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { promisify } from 'node:util'
import { CERUDEN_DATA, ask } from '../release-figures/ask-engine.mjs'
import { readFootprint } from '../release-figures/process-footprint.mjs'

const [app, helper, out] = process.argv.slice(2)
const run = promisify(execFile)
const FAST = 'ceruden-chat-window'
/** "Open full Ceruden", in a window that opens at 1180 by 780. */
const FULL_BUTTON = '1156,767'
/** "Set up later", on the welcome a throwaway Mac gets. */
const LATER_BUTTON = '525,640'
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const figures = { launches: [] }

mkdirSync(out, { recursive: true })
try {
  for (let at = 0; at < 5; at += 1) {
    const from = Date.now()
    execFileSync('open', ['-a', app])
    await until(() => pid(FAST), 15_000, 'the fast window did not open')
    const row = { windowProcessMs: Date.now() - from }
    await until(() => ask('repo.list'), 60_000, 'nothing answered behind the window')
    row.engineMs = Date.now() - from
    figures.launches.push(row)
    await sleep(at === 0 ? 20_000 : 3000)
    if (at === 0) {
      await picture('fast')
      figures.inFront = inFront()
      figures.fastMb = readFootprint(pid(FAST)).appMb
      figures.behindMb = readFootprint(behind())
      figures.restPercent = await busyAtRest()
      await press(LATER_BUTTON)
      await sleep(3000)
      await picture('fast-later')
      await openFull()
    }
    await quit()
  }
  await watchLaunch()
  await preferFull()
  // Opened by a letter typed into its message box, the way the suite times it.
  figures.typedMs = []
  for (let at = 0; at < 4; at += 1) {
    figures.typedMs.push(await typed())
    await sleep(3000)
    await quit()
  }
} catch (error) {
  figures.error = String(error?.stack ?? error)
  await picture('failed')
  process.exitCode = 1
} finally {
  writeFileSync(path.join(out, 'one-app.json'), `${JSON.stringify(figures, null, 2)}\n`)
  console.log(JSON.stringify(figures, null, 2))
}

/** Opening the full window promotes or cleanly hands off from the engine behind the fast one, and outlives it. */
async function openFull() {
  const before = behind()
  const from = Date.now()
  await press(FULL_BUTTON)
  await until(async () => (await status()) === 'available', 30_000, 'the full window did not open')
  figures.fullMs = Date.now() - from
  const fullPid = fullAlone() || behind()
  figures.fullIsSameProgram = behind() === before
  figures.fullHandedOff = !behind() && Boolean(fullPid) && fullPid !== before
  await sleep(5000)
  await picture('full')
  process.kill(pid(FAST), 'SIGTERM')
  await sleep(3000)
  const afterPid = fullAlone() || behind()
  figures.fullOutlivesFast = Boolean(fullPid) && afterPid === fullPid && !(behind() && fullAlone())
  await picture('full-alone')
  if (fullPid) {
    process.kill(fullPid, 'SIGTERM')
  }
  await until(() => !behind() && !fullAlone(), 20_000, 'the full app did not close')
}

/** Every step is still tried on a window that opened behind another app's; `inFront` reports it. */
function press(at) {
  execFileSync('open', ['-a', app])
  return run(helper, ['click', '--pid', String(pid(FAST)), '--at', at, '--count', '1'])
}

/** The share of one core each of our programs uses while nobody touches it. */
async function busyAtRest() {
  const from = used()
  await sleep(30_000)
  const share = {}
  for (const [id, { seconds, name }] of used()) {
    share[`${name} ${id}`] = +(((seconds - (from.get(id)?.seconds ?? 0)) / 30) * 100).toFixed(3)
  }
  return share
}

function used() {
  const rows = execFileSync('ps', ['-axo', 'pid=,time=,command='], { encoding: 'utf8' })
    .split('\n')
    .map((line) => /^\s*(\d+)\s+(\d+):([\d.]+)\s+(.*Ceruden\.app.*)$/.exec(line))
  return new Map(
    rows.filter(Boolean).map(([, id, minutes, seconds, command]) => {
      const name = /--type=\S+/.exec(command)?.[0] ?? path.basename(command.split(' --')[0])
      return [id, { seconds: minutes * 60 + +seconds, name }]
    })
  )
}

function inFront() {
  const front = execFileSync('lsappinfo', ['front'], { encoding: 'utf8' }).trim()
  return execFileSync('lsappinfo', ['info', '-only', 'name', front], { encoding: 'utf8' }).trim()
}

/** What the window is busy with as it opens. Watching slows it, so this launch is not timed. */
async function watchLaunch() {
  const file = path.join(out, 'launch-sample.txt')
  const watching = run('sample', [FAST, '3', '1', '-wait', '-mayDie', '-file', file]).catch(
    (error) => {
      figures.sampleError = String(error.stderr || error.message).slice(0, 300)
    }
  )
  await sleep(1500)
  execFileSync('open', ['-a', app])
  await watching
  await quit()
}

/** Chosen in either window's settings: the icon then opens the full app by itself. */
async function preferFull() {
  const choice = path.join(CERUDEN_DATA, 'opens-in-full-window')
  writeFileSync(choice, '')
  execFileSync('open', ['-a', app])
  await until(async () => (await status()) === 'available', 60_000, 'the full window did not open')
  await sleep(3000)
  figures.choiceOpensFull = !pid(FAST) && !behind()
  figures.chosenInFront = inFront()
  await picture('chosen-full')
  process.kill(pid('Ceruden'), 'SIGTERM')
  await until(() => !pid('Ceruden'), 20_000, 'the full app did not close')
  unlinkSync(choice)
}

async function quit() {
  const running = pid(FAST)
  if (running) {
    process.kill(running, 'SIGTERM')
  }
  const from = Date.now()
  await until(() => !behind(), 20_000, 'Ceruden outlived its window')
  figures.goneMs = Date.now() - from
  await sleep(700)
}

async function typed() {
  const args = ['echo', '--pid', 0, '--region', '370,640,700,36', '--probe', 'ademarkqz']
  const open = JSON.stringify([{ kind: 'open', appPath: app }])
  args.push('--interval-ms', 30, '--timeout-s', 20, '--triggers', open)
  args.push('--frames', path.join(out, 'typed-frames.json'))
  try {
    const { stdout } = await run(helper, args.map(String), { encoding: 'utf8' })
    return JSON.parse(stdout.trim().split('\n').at(-1) || '{}')
  } catch (error) {
    return { failed: String(error.stdout || error.message).slice(0, 300) }
  }
}

function pid(name) {
  return found('-x', name)
}

function behind() {
  return found('-f', 'MacOS/Ceruden .*--behind-fast-window')
}

function fullAlone() {
  try {
    const behindPid = behind()
    return (
      execFileSync('pgrep', ['-x', 'Ceruden'], { encoding: 'utf8' })
        .split('\n')
        .map(Number)
        .find((id) => id > 0 && id !== behindPid) || 0
    )
  } catch {
    return 0
  }
}

function found(...by) {
  try {
    return Number(execFileSync('pgrep', by, { encoding: 'utf8' }).split('\n')[0]) || 0
  } catch {
    return 0
  }
}

async function picture(name) {
  execFileSync('screencapture', ['-x', path.join(out, `${name}.png`)])
}

async function until(done, ms, words) {
  const end = Date.now() + ms
  while (Date.now() < end) {
    if (await done()) {
      return
    }
    await sleep(25)
  }
  throw new Error(words)
}

async function status() {
  return (await ask('status.get'))?.result?.desktopWindowStatus
}
