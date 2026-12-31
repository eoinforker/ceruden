#!/usr/bin/env node
// Installs the phone app on a running Android emulator, pairs it with a real engine and sends a message, with pictures.
import { execFileSync, spawn } from 'node:child_process'
import { mkdirSync, openSync, readFileSync, writeFileSync } from 'node:fs'
import { connect } from 'node:net'
import { homedir } from 'node:os'
import path from 'node:path'
import { createInterface } from 'node:readline'
import { createProject } from '../performance/release-figures/scratch-project.mjs'
import { startStandInModel } from '../performance/release-figures/stand-in-model.mjs'

const [apk, engine, out] = process.argv.slice(2)
const PACKAGE = 'com.ceruden.app'
// The emulator reaches this computer here.
const HOST = '10.0.2.2'
const engineData = path.join(out, '..', 'engine-data')
const project = path.join(homedir(), 'harbor-tours')
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const found = {}

mkdirSync(out, { recursive: true })
createProject(project)
const model = await startStandInModel()
const server = spawn(
  process.execPath,
  [engine, '--port', '6931', '--mobile-pairing', '--pairing-address', HOST, '--json'],
  {
    env: {
      ...process.env,
      CERUDEN_USER_DATA: engineData,
      ANTHROPIC_BASE_URL: model.url
    },
    stdio: ['ignore', 'pipe', openSync(path.join(out, 'engine.log'), 'a')]
  }
)

try {
  const pairing = await pairingUrl()
  await addProject()
  adb('install', '-r', apk)
  found.installed = true
  // A slow emulator's own home screen can freeze and cover the app with a box about it.
  adb('shell', 'settings', 'put', 'global', 'hide_error_dialogs', '1')
  adb('logcat', '-c')
  const from = Date.now()
  adb('shell', 'am', 'start', '-W', '-n', launcher())
  await see(/^scan code$/i, 60_000)
  found.firstScreenMs = Date.now() - from
  await picture('1-first-screen')

  // The code is a key to this engine, so it is never printed.
  adb('shell', `am start -W -a android.intent.action.VIEW -d '${pairing}' ${PACKAGE}`)
  await tap(/^pair$/i, 30_000)
  await sleep(4000)
  await picture('2-paired')
  for (let at = 0; at < 4 && (await skipIntro()); at += 1) {
    await sleep(1500)
  }
  await picture('3-after-intro')
  await see(/harbor-tours/i, 40_000)
  found.showsProject = true
  await picture('4-home')

  await tap(/harbor-tours/i, 10_000)
  await sleep(5000)
  await picture('5-project')
  // Back to the computer, then to home and its tabs.
  adb('shell', 'input', 'keyevent', 'KEYCODE_BACK')
  await see(/^Bots, /, 10_000)
  await sleep(1000)
  adb('shell', 'input', 'keyevent', 'KEYCODE_BACK')
  for (const tab of ['Feed', 'Sessions', 'Usage', 'More']) {
    await tap(new RegExp(`^${tab}\\b`), 10_000)
    await sleep(2500)
    await picture(`6-${tab.toLowerCase()}`)
  }
} catch (error) {
  found.error = String(error?.message ?? error)
  await picture('failed')
  writeFileSync(path.join(out, 'failed.xml'), screen())
  process.exitCode = 1
} finally {
  const log = adb('logcat', '-d', '-s', 'ReactNativeJS:*', 'AndroidRuntime:E')
  writeFileSync(path.join(out, 'app.log'), withoutCodes(log))
  found.crashed = /FATAL EXCEPTION/.test(log)
  found.froze = adb('logcat', '-d', '-s', 'ActivityManager:E').includes(`ANR in ${PACKAGE}`)
  if (found.crashed || found.froze) {
    process.exitCode = 1
  }
  server.kill()
  model.close()
  writeFileSync(path.join(out, 'found.json'), `${JSON.stringify(found, null, 2)}\n`)
  console.log(JSON.stringify(found, null, 2))
}

function adb(...args) {
  return execFileSync('adb', args, {
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
    timeout: 120_000
  })
}

function withoutCodes(text) {
  return text.replaceAll(/ceruden:\/\/pair\S*/g, 'ceruden://pair…')
}

function launcher() {
  return adb('shell', 'cmd', 'package', 'resolve-activity', '--brief', PACKAGE)
    .trim()
    .split('\n')
    .at(-1)
}

async function pairingUrl() {
  const lines = createInterface({ input: server.stdout })
  const give = setTimeout(() => lines.close(), 60_000)
  for await (const line of lines) {
    const url = line.startsWith('{') ? JSON.parse(line).pairing?.url : undefined
    if (url) {
      clearTimeout(give)
      server.stdout.resume()
      return url
    }
  }
  throw new Error('the engine gave no pairing code')
}

function addProject() {
  const { transports, authToken } = JSON.parse(
    readFileSync(path.join(engineData, 'ceruden-runtime.json'), 'utf8')
  )
  const request = {
    id: '1',
    authToken,
    method: 'repo.add',
    params: { path: project, kind: 'git' }
  }
  return new Promise((resolve, reject) => {
    const socket = connect(transports.find(({ kind }) => kind === 'unix').endpoint)
    socket.on('error', reject)
    socket.once('data', (answer) => {
      socket.destroy()
      const { ok } = JSON.parse(String(answer).split('\n')[0])
      return ok ? resolve() : reject(new Error('the engine did not take the project'))
    })
    socket.write(`${JSON.stringify(request)}\n`)
  })
}

/** Everything on the phone's screen, as Android describes it to a screen reader. */
function screen() {
  try {
    adb('shell', 'uiautomator', 'dump', '/sdcard/screen.xml')
    return adb('shell', 'cat', '/sdcard/screen.xml')
  } catch {
    return ''
  }
}

function nodes(xml) {
  return [...xml.matchAll(/<node [^>]*>/g)].map(([node]) => {
    const read = (name) => node.match(new RegExp(` ${name}="([^"]*)"`))?.[1] ?? ''
    const [left, top, right, bottom] = (read('bounds').match(/\d+/g) ?? []).map(Number)
    return {
      words: [read('text'), read('content-desc')],
      x: (left + right) / 2,
      y: (top + bottom) / 2
    }
  })
}

async function see(pattern, ms) {
  const end = Date.now() + ms
  while (Date.now() < end) {
    const hit = nodes(screen()).find(({ words }) => words.some((word) => pattern.test(word)))
    if (hit) {
      return hit
    }
    await sleep(500)
  }
  throw new Error(`never showed ${pattern}`)
}

async function tap(pattern, ms) {
  const { x, y } = await see(pattern, ms)
  adb('shell', 'input', 'tap', String(Math.round(x)), String(Math.round(y)))
}

async function skipIntro() {
  try {
    await tap(/^(use chat|not now|skip|continue|maybe later|done)$/i, 3000)
    return true
  } catch {
    return false
  }
}

async function picture(name) {
  const png = execFileSync('adb', ['exec-out', 'screencap', '-p'], { maxBuffer: 64 * 1024 * 1024 })
  writeFileSync(path.join(out, `${name}.png`), png)
}
