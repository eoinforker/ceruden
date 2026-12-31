#!/usr/bin/env node
// Drives the native chat window on a throwaway Mac, on a real engine with a stand-in model, and writes its figures.
import { execFile, execFileSync, spawn } from 'node:child_process'
import { existsSync, mkdirSync, openSync, statSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import path from 'node:path'
import { promisify } from 'node:util'
import { ask, CERUDEN_DATA, ENGINE_FILE } from '../release-figures/ask-engine.mjs'
import { readFootprint, stopTree } from '../release-figures/process-footprint.mjs'
import { createProject } from '../release-figures/scratch-project.mjs'
import { startStandInModel } from '../release-figures/stand-in-model.mjs'
import { lettersOnScreen } from './letters-on-screen.mjs'

const [app, helper, out] = process.argv.slice(2)
const engine = path.join(app, 'Contents/Resources/engine/cerudend/cerudend.js')
const node = path.join(app, 'Contents/Resources/engine/node')
const BINARY = 'ceruden-chat-window'
const run = promisify(execFile)
// Where the message box's first line and the messages sit in the 1180 by 780 window.
const BOX = '370,640,700,36'
const MESSAGES = '290,45,880,570'
const project = path.join(homedir(), 'chat-window-project')
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const figures = {}

mkdirSync(out, { recursive: true })
createProject(project)
const model = await startStandInModel()
const log = openSync(path.join(out, 'engine.log'), 'a')
const startEngine = () =>
  spawn(node, [engine, '--port', '6931', '--json'], {
    env: { ...process.env, CERUDEN_USER_DATA: CERUDEN_DATA, ANTHROPIC_BASE_URL: model.url },
    stdio: ['ignore', log, log]
  })
let server = startEngine()

try {
  await until(() => existsSync(ENGINE_FILE), 60_000, 'the engine did not start')
  await until(() => ask('repo.add', { path: project, kind: 'git' }), 30_000, 'no project')

  await open()
  await picture('empty')
  figures.firstWordNewChatMs = await repeat(4, async (at) => {
    if (at > 0) {
      await keys('cmd+n')
      await sleep(1200)
    }
    const row = await watch('Hello', [{ kind: 'type', text: `say hi ${at}` }, { kind: 'enter' }])
    await sleep(2500)
    return row
  })
  await picture('chat')
  // Quiet typing is read from the screen itself: this Mac's recording drops or holds back single frames.
  figures.typingMs = await typing(40)
  await keys('cmd+n')
  await sleep(800)
  const letters = path.join(out, 'letters')
  figures.lettersOnScreen = await lettersOnScreen({ helper, pid: pid(), box: BOX, out: letters })
  figures.firstWordOpenChatMs = await repeat(3, async (at) => {
    // Words every line has: the first line can scroll away before it is read.
    const row = await watch('answer with', [
      { kind: 'type', text: `STREAM ${at}` },
      { kind: 'enter' }
    ])
    if (at === 0) {
      await sleep(4000)
      await picture('streaming')
      figures.typingWhileStreamingMs = await typing(30)
    }
    await keys('escape')
    await sleep(2500)
    await keys('cmd+n')
    await sleep(800)
    await watch('Hello', [{ kind: 'type', text: `greet ${at}` }, { kind: 'enter' }])
    await sleep(2000)
    return row
  })
  await sleep(10_000)
  figures.windowMb = readFootprint(pid()).appMb
  figures.engineMb = readFootprint(server.pid)
  const before = cpuSeconds(pid())
  await sleep(20_000)
  figures.windowRestCpuPercent = ((cpuSeconds(pid()) - before) / 20) * 100

  // A run cut short still keeps what it has.
  console.log(JSON.stringify(figures))
  figures.switching = await switching()
  await picture('long-chat')

  figures.launchMs = await repeat(5, async () => {
    await quit()
    const row = await launch()
    await sleep(1500)
    return row
  })
  await picture('relaunched')

  // The window should say so, then come back by itself.
  stopTree(server.pid)
  await sleep(2500)
  await picture('engine-stopped')
  server = startEngine()
  await sleep(12_000)
  await picture('engine-back')

  // As people open it: nothing running, so it starts the engine it came with.
  stopTree(server.pid)
  figures.launchAloneMs = await repeat(4, async () => {
    await quit()
    await until(async () => !(await ask('repo.list')), 15_000, 'its engine outlived the window')
    const from = Date.now()
    const row = await launch()
    await until(() => ask('repo.list'), 30_000, 'the window did not start its engine')
    return { ...row, engine_ms: Date.now() - from }
  })
  await picture('alone')
} catch (error) {
  figures.error = String(error?.stack ?? error)
  await picture('failed')
} finally {
  await quit()
  stopTree(server.pid)
  model.close()
  writeFileSync(path.join(out, 'figures.json'), `${JSON.stringify(figures, null, 2)}\n`)
  console.log(JSON.stringify(figures, null, 2))
}
const missed = [
  ...[figures.firstWordNewChatMs, figures.firstWordOpenChatMs].flat().map((row) => row?.ms),
  ...(figures.launchMs ?? [null]).map((row) => row?.ready_ms),
  ...(figures.launchAloneMs ?? [null]).map((row) => row?.ready_ms),
  figures.typingWhileStreamingMs?.p50
].filter((ms) => !(ms > 0)).length
const { typed, shown } = figures.lettersOnScreen ?? { typed: 1, shown: 0 }
if (figures.error || missed || shown < typed) {
  console.error(
    `${missed} figures are missing, ${typed - shown} letters never drew. ${figures.error ?? ''}`
  )
  process.exitCode = 1
}

async function drive(...args) {
  const frames = ['lag', 'watch', 'echo'].includes(args[0])
  const extra = frames ? ['--frames', path.join(out, `${args[0]}-${Date.now()}.json`)] : []
  try {
    // Not a blocking call: the stand-in model answers from this process.
    const { stdout } = await run(helper, [...args, ...extra].map(String), { encoding: 'utf8' })
    return JSON.parse(stdout.trim().split('\n').at(-1) || '{}')
  } catch (error) {
    return { failed: String(error.stdout || error.message).slice(0, 400) }
  }
}

/** From the open request to a letter typed into the message box being on screen. */
function launch() {
  return drive(
    'echo',
    '--pid',
    0,
    '--region',
    BOX,
    '--probe',
    'ademarkqz',
    '--interval-ms',
    30,
    '--timeout-s',
    20,
    '--triggers',
    JSON.stringify([{ kind: 'open', appPath: app }])
  )
}

function watch(text, triggers) {
  return drive(
    'watch',
    '--pid',
    pid(),
    '--text',
    text,
    '--region',
    MESSAGES,
    '--timeout-s',
    30,
    '--triggers',
    JSON.stringify(triggers)
  )
}

/** 100 switches, 200 ms apart, between a chat of 100 messages and a short one. */
async function switching() {
  await keys('cmd+n')
  await sleep(800)
  await repeat(50, (at) =>
    watch(`step ${at + 1} please`, [
      { kind: 'type', text: `step ${at + 1} please` },
      { kind: 'enter' }
    ])
  )
  await sleep(6000)
  const both = async () => {
    for (const combo of ['alt+down', 'alt+up']) {
      const next = sleep(200)
      await keys(combo)
      await next
    }
  }
  await repeat(3, both)
  const before = cpuSeconds(pid())
  await repeat(50, both)
  const found = {
    cpuSeconds: cpuSeconds(pid()) - before,
    busyMb: readFootprint(pid()).appMb,
    programMb: Math.round(statSync(path.join(app, 'Contents/MacOS', BINARY)).size / 1024 ** 2)
  }
  await sleep(12_000)
  return { ...found, idleMb: readFootprint(pid()).appMb }
}

function typing(count) {
  const each = ['--count', count, '--interval-ms', 150]
  return drive('lag', '--pid', pid(), '--region', BOX, ...each)
}

function keys(combo) {
  return drive('keys', '--pid', pid(), '--combo', combo)
}

async function open() {
  execFileSync('open', ['-a', app])
  await until(() => pid(), 15_000, 'the window did not open')
  await sleep(2500)
}

async function quit() {
  const running = pid()
  if (running) {
    process.kill(running, 'SIGTERM')
    await until(() => !pid(), 10_000, 'the window did not close')
    await sleep(700)
  }
}

function pid() {
  try {
    return Number(execFileSync('pgrep', ['-x', BINARY], { encoding: 'utf8' }).split('\n')[0]) || 0
  } catch {
    return 0
  }
}

function cpuSeconds(of) {
  const time = execFileSync('ps', ['-o', 'time=', '-p', String(of)], { encoding: 'utf8' }).trim()
  return time.split(':').reduce((total, part) => total * 60 + Number(part), 0)
}

async function picture(name) {
  execFileSync('screencapture', ['-x', path.join(out, `${name}.png`)])
}

async function repeat(times, step) {
  const rows = []
  for (let at = 0; at < times; at += 1) {
    rows.push(await step(at))
  }
  return rows
}

async function until(done, ms, words) {
  const end = Date.now() + ms
  while (Date.now() < end) {
    if (await done()) {
      return
    }
    await sleep(100)
  }
  throw new Error(words)
}
