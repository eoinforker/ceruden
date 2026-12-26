#!/usr/bin/env node
// Launches the app as the suite left it, types as soon as there is a window, and saves what the app did meanwhile.
import { execFileSync, spawn } from 'node:child_process'
import { openSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { stopTree } from './process-footprint.mjs'

const [out] = process.argv.slice(2)
const PORT = 9378
const GIVE_UP_MS = 45_000
const TYPE_EVERY_MS = 50
const IDLE_AFTER_MS = 60_000
const IDLE_SAMPLE_S = 15
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

for (const name of ['launch-1', 'launch-2']) {
  await explain(name, name === 'launch-2')
  await sleep(3000)
}
process.exit()

async function explain(name, thenIdle) {
  const startedAt = Date.now()
  const steps = openSync(path.join(out, `${name}.log`), 'w')
  const child = spawn(
    '/Applications/Ceruden.app/Contents/MacOS/Ceruden',
    [`--remote-debugging-port=${PORT}`],
    {
      env: { ...process.env, CERUDEN_STARTUP_DIAGNOSTICS: '1' },
      stdio: ['ignore', 'ignore', steps]
    }
  )
  try {
    const send = await until(connectToWindow)
    await send('Profiler.enable')
    await send('Profiler.setSamplingInterval', { interval: 500 })
    await send('Profiler.start')
    await send('Runtime.evaluate', { expression: `(${watchTyping.toString()})()` })
    const profiledFrom = Date.now() - startedAt
    const typing = setInterval(() => typeLetter(send), TYPE_EVERY_MS)
    const seen = await until(async () => {
      const { result } = await send('Runtime.evaluate', {
        expression: 'JSON.stringify(window.typingSeen)',
        returnByValue: true
      })
      const value = JSON.parse(result.value)
      return value.shownAt ? value : null
    }).catch(() => null)
    clearInterval(typing)
    const { profile } = await send('Profiler.stop')
    writeFileSync(path.join(out, `${name}.cpuprofile`), JSON.stringify(profile))
    writeFileSync(
      path.join(out, `${name}.json`),
      JSON.stringify({ startedAt, profiledFrom, seen }, null, 1)
    )
    const { data } = await send('Page.captureScreenshot', { format: 'png' })
    writeFileSync(path.join(out, `${name}.png`), Buffer.from(data, 'base64'))
    if (thenIdle) {
      await sleep(IDLE_AFTER_MS)
      sampleIdle(child.pid)
    }
    await Promise.race([send('Browser.close'), sleep(2000)])
    await sleep(3000)
  } catch (error) {
    console.error(name, error)
  }
  stopTree(child.pid)
}

/** What each of the app's processes does while nobody touches it. */
function sampleIdle(rootPid) {
  const rows = execFileSync('ps', ['-axo', 'pid=,ppid=,time=,command='], { encoding: 'utf8' })
    .split('\n')
    .map((line) => line.trim().split(/\s+/))
  const tree = new Set([String(rootPid)])
  for (const [pid, parent] of rows) {
    if (tree.has(parent)) {
      tree.add(pid)
    }
  }
  const busy = rows.filter(([pid, , , command]) => tree.has(pid) && command?.includes('Ceruden'))
  writeFileSync(path.join(out, 'idle-processes.txt'), busy.map((row) => row.join(' ')).join('\n'))
  const top = ['-l', '3', '-s', '5', '-stats', 'pid,cpu,idlew,command', '-o', 'cpu', '-n', '15']
  writeFileSync(path.join(out, 'idle-top.txt'), execFileSync('top', top))
  for (const [pid] of busy.slice(0, 4)) {
    try {
      execFileSync('sample', [
        pid,
        String(IDLE_SAMPLE_S),
        '-file',
        path.join(out, `idle-${pid}.txt`)
      ])
    } catch (error) {
      console.error('sample', pid, String(error))
    }
  }
}

function watchTyping() {
  const seen = (window.typingSeen = { gaps: [] })
  document.addEventListener('keydown', () => (seen.firstKeyAt ??= Date.now()), true)
  let last = Date.now()
  let before = null
  const frame = () => {
    const now = Date.now()
    if (now - last > 100) {
      seen.gaps.push([last, now - last])
    }
    last = now
    const box = document.activeElement?.closest('textarea,[contenteditable=true]')
    if (box) {
      seen.boxAt ??= now
      const text = box.value ?? box.innerText
      before ??= text
      if (text !== before) {
        seen.shownAt = now
        seen.letters = text.length - before.length
        return
      }
    }
    requestAnimationFrame(frame)
  }
  frame()
}

function typeLetter(send) {
  const key = { key: 'q', code: 'KeyQ' }
  send('Input.dispatchKeyEvent', { type: 'keyDown', text: 'q', ...key }).catch(() => {})
  send('Input.dispatchKeyEvent', { type: 'keyUp', ...key }).catch(() => {})
}

async function connectToWindow() {
  const pages = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json()
  const page = pages.find((candidate) => candidate.url.includes('renderer/index.html'))
  if (!page) {
    return null
  }
  const socket = new WebSocket(page.webSocketDebuggerUrl)
  await new Promise((resolve, reject) => {
    socket.onopen = resolve
    socket.onerror = reject
  })
  const waiting = new Map()
  socket.onmessage = ({ data }) => {
    const { id, result, error } = JSON.parse(data)
    waiting.get(id)?.(result ?? { error })
    waiting.delete(id)
  }
  let calls = 0
  return (method, params = {}) =>
    new Promise((resolve) => {
      waiting.set(++calls, resolve)
      socket.send(JSON.stringify({ id: calls, method, params }))
    })
}

async function until(attempt) {
  const deadline = Date.now() + GIVE_UP_MS
  for (;;) {
    const result = await attempt().catch(() => null)
    if (result) {
      return result
    }
    if (Date.now() > deadline) {
      throw new Error('gave up waiting')
    }
    await sleep(10)
  }
}
