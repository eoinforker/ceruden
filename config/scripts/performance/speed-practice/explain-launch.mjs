#!/usr/bin/env node
// Launches the app as the suite left it, and saves what it did until the open chat takes typing.
import { spawn } from 'node:child_process'
import { openSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { chromium } from '@playwright/test'
import { stopTree } from './process-footprint.mjs'

const [out] = process.argv.slice(2)
const PORT = 9378
const GIVE_UP_MS = 45_000
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

for (const name of ['launch-1', 'launch-2']) {
  await explain(name)
  await sleep(3000)
}
process.exit()

async function explain(name) {
  const startedAt = performance.now()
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
    const page = await until(findWindow)
    const session = await page.context().newCDPSession(page)
    await session.send('Emulation.setFocusEmulationEnabled', { enabled: true })
    await session.send('Profiler.enable')
    await session.send('Profiler.setSamplingInterval', { interval: 500 })
    await session.send('Profiler.start')
    const profiledFrom = performance.now() - startedAt
    await until(() => page.evaluate(takesTyping)).catch(() => {})
    const typingAt = performance.now() - startedAt
    const { profile } = await session.send('Profiler.stop')
    writeFileSync(path.join(out, `${name}.cpuprofile`), JSON.stringify(profile))
    console.log(name, { profiledFrom, typingAt })
    await sleep(4000)
    await page.screenshot({ path: path.join(out, `${name}.png`) })
    await page
      .context()
      .browser()
      .newBrowserCDPSession()
      .then((browser) => browser.send('Browser.close'))
      .catch(() => {})
    await sleep(4000)
  } catch (error) {
    console.error(name, error)
  }
  stopTree(child.pid)
}

let browser

async function findWindow() {
  if (!browser?.isConnected()) {
    browser = await chromium.connectOverCDP(`http://127.0.0.1:${PORT}`)
  }
  const pages = browser.contexts().flatMap((context) => context.pages())
  return pages.find((page) => page.url().includes('renderer/index.html'))
}

function takesTyping() {
  return Boolean(document.activeElement?.matches('textarea,[contenteditable=true]'))
}

async function until(attempt) {
  const deadline = performance.now() + GIVE_UP_MS
  for (;;) {
    const result = await attempt().catch(() => null)
    if (result) {
      return result
    }
    if (performance.now() > deadline) {
      throw new Error('gave up waiting')
    }
    await sleep(10)
  }
}
