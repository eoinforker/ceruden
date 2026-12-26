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
const SAMPLE_S = 14
const SAMPLE_EVERY_MS = 5
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

// Cold first: the disk cache is emptied, as it is for someone's first launch of the day.
for (const name of ['launch-cold', 'launch-warm']) {
  if (name === 'launch-cold') {
    execFileSync('sudo', ['purge'])
  }
  await explain(name)
  await sleep(3000)
}
process.exit()

async function explain(name) {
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
  const samplePath = path.join(out, `${name}-main.txt`)
  const sampling = [child.pid, SAMPLE_S, SAMPLE_EVERY_MS].map(String)
  const sample = spawn('sample', [...sampling, '-file', samplePath], { stdio: 'ignore' })
  const sampled = new Promise((resolve) => sample.once('close', resolve))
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
    await sampled
    if (name === 'launch-warm') {
      await explainNewChats(send)
    }
    await Promise.race([send('Browser.close'), sleep(2000)])
    await sleep(3000)
  } catch (error) {
    console.error(name, error)
  }
  stopTree(child.pid)
}

/** Opens chats with the shortcut and types at once, as someone does; saves what the window did until letters showed. */
async function explainNewChats(send) {
  const seen = []
  for (let count = 0; count < 3; count++) {
    await sleep(2000)
    await send('Profiler.start')
    await send('Runtime.evaluate', { expression: `(${watchNewChat.toString()})()` })
    const key = { key: 't', code: 'KeyT', windowsVirtualKeyCode: 84, modifiers: 1 | 4 }
    send('Input.dispatchKeyEvent', { type: 'keyDown', ...key })
    send('Input.dispatchKeyEvent', { type: 'keyUp', ...key })
    const typing = setInterval(() => typeLetter(send), TYPE_EVERY_MS)
    await sleep(3000)
    clearInterval(typing)
    const { profile } = await send('Profiler.stop')
    writeFileSync(path.join(out, `new-chat-${count}.cpuprofile`), JSON.stringify(profile))
    const { result } = await send('Runtime.evaluate', {
      expression: 'JSON.stringify(window.newChatSeen)',
      returnByValue: true
    })
    seen.push(JSON.parse(result.value))
  }
  writeFileSync(path.join(out, 'new-chat.json'), JSON.stringify(seen, null, 1))
}

/** Every change to the box being typed in, with the time since the shortcut. */
function watchNewChat() {
  const seen = (window.newChatSeen = [])
  const from = performance.now()
  let last = null
  const frame = () => {
    const box = document.activeElement?.closest('textarea,[contenteditable=true]')
    const letters = box ? (box.value ?? box.innerText).trim().length : -1
    if (letters !== last) {
      last = letters
      seen.push([Math.round(performance.now() - from), letters])
    }
    if (seen.length < 40) {
      requestAnimationFrame(frame)
    }
  }
  frame()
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
