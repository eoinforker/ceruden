#!/usr/bin/env node
// Uses the installed one-app test build on a throwaway Linux or Windows machine as people would, and writes how it went:
//   [ONE_APP_IMAGE=<AppImage>] node config/scripts/performance/chat-window/prove-one-app.mjs <folder for pictures and figures>
import { mkdirSync, unlinkSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { CERUDEN_DATA, ask } from '../release-figures/ask-engine.mjs'
import { desktop, openFull, running } from './one-app-desktop.mjs'

const out = path.resolve(process.argv[2])
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const figures = { opens: desktop.from(), launches: [], goneMs: {} }

mkdirSync(out, { recursive: true })
try {
  await launch()
  await sleep(10_000)
  picture('fast')
  figures.desktopIdentity = desktop.identity(running().fast.pid)
  figures.cli = desktop.cli()
  await full()

  await launch()
  await again()
  process.kill(running().fast.pid, 'SIGKILL')
  await gone('fastCrashed')

  await launch()
  desktop.close(running().fast.pid)
  await gone('fastClosed')

  await link()
  await preferFull()
  for (let at = 0; at < 3; at += 1) {
    await launch()
    desktop.close(running().fast.pid)
    await gone('fastClosed')
  }
} catch (error) {
  figures.error = String(error?.stack ?? error)
  figures.running = running().left
  picture('failed')
  process.exitCode = 1
} finally {
  writeFileSync(path.join(out, 'one-app.json'), `${JSON.stringify(figures, null, 2)}\n`)
  console.log(JSON.stringify(figures, null, 2))
}

async function launch() {
  const { from, shownMs } = await desktop.open()
  await until(() => ask('repo.list'), 90_000, 'nothing answered behind the window')
  figures.launches.push({ shownMs, engineMs: Date.now() - from })
  await until(() => running().behind, 5000, 'the full app is not behind the window')
}

/** Opening the full window hands off cleanly from the fast window's engine, and outlives the fast window. */
async function full() {
  const { behind, fast } = running()
  const from = Date.now()
  openFull(behind)
  await until(async () => (await status()) === 'available', 60_000, 'the full window did not open')
  figures.fullMs = Date.now() - from
  const beforeClose = running()
  const fullProc = beforeClose.alone ?? beforeClose.behind
  await sleep(8000)
  picture('full')
  desktop.close(fast.pid)
  await until(() => !running().fast, 15_000, 'the fast window did not close')
  await sleep(3000)
  const after = running()
  const surviving = after.alone ?? after.behind
  const singleFullOwner = Boolean(surviving) && !(after.behind && after.alone)
  figures.fullOutlivesFast =
    singleFullOwner &&
    surviving.pid === fullProc?.pid &&
    (after.alone ? !after.behind : after.behind?.pid === behind.pid)
  if (!figures.fullOutlivesFast) {
    throw new Error('the full window did not cleanly outlive the fast window')
  }
  picture('full-alone')
  desktop.close(surviving.pid)
  await gone('fullClosed')
}

/** The icon pressed twice brings the one window forward. */
async function again() {
  desktop.press()
  await sleep(4000)
  figures.oneWindow =
    running().left.filter((one) => one.exe.includes('ceruden-chat-window')).length === 1
  if (!figures.oneWindow) {
    throw new Error('the icon opened a second fast window')
  }
}

/** A link opens the full app by itself. */
async function link() {
  desktop.link('ceruden://open')
  await until(async () => (await status()) === 'available', 90_000, 'the link did not open Ceruden')
  await sleep(3000)
  const { fast, alone } = running()
  figures.linkOpensFull = Boolean(alone && !fast)
  picture('link')
  if (!figures.linkOpensFull) {
    throw new Error('the link opened the fast window')
  }
  desktop.close(alone.pid)
  await gone('linkClosed')
}

/** Chosen in either window's settings: the icon then opens the full app by itself. */
async function preferFull() {
  const choice = path.join(CERUDEN_DATA, 'opens-in-full-window')
  writeFileSync(choice, '')
  desktop.press()
  await until(async () => (await status()) === 'available', 90_000, 'the full window did not open')
  await sleep(3000)
  const { fast, alone } = running()
  figures.choiceOpensFull = Boolean(alone && !fast)
  if (!figures.choiceOpensFull) {
    throw new Error('the icon opened the fast window although the full one was chosen')
  }
  desktop.close(alone.pid)
  await gone('chosenFullClosed')
  unlinkSync(choice)
}

async function gone(how) {
  const from = Date.now()
  await until(() => running().left.length === 0, 30_000, `something is left running: ${how}`)
  figures.goneMs[how] = Date.now() - from
  figures.terminalHostsKept = running().daemons
  await sleep(1000)
}

function picture(name) {
  try {
    desktop.picture(path.join(out, `${name}.png`))
  } catch (error) {
    console.log(`no picture of ${name}: ${error.message}`)
  }
}

async function until(done, ms, words) {
  const end = Date.now() + ms
  while (Date.now() < end) {
    // The engine may be writing what is being read.
    if (
      await Promise.resolve()
        .then(done)
        .catch(() => false)
    ) {
      return
    }
    await sleep(25)
  }
  throw new Error(words)
}

async function status() {
  return (await ask('status.get'))?.result?.desktopWindowStatus
}
