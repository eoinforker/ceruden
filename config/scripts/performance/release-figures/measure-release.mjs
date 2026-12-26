#!/usr/bin/env node
// Measures a packaged Ceruden as a user runs it. Usage: docs/readme/release-figures.md.
import { cpus, homedir, release, totalmem } from 'node:os'
import { writeFileSync } from 'node:fs'
import path from 'node:path'
import { parseArgs } from 'node:util'
import { setUp, askForLongReply, launchApp, openChat, sayHi, typingDelays } from './app-driver.mjs'
import { readFootprint, stopTree } from './process-footprint.mjs'
import { createProject } from './scratch-project.mjs'
import { startStandInModel } from './stand-in-model.mjs'

const LAUNCHES = 5
const CHATS = 5
const KEYS = 60

const { values: options, positionals: appArgs } = parseArgs({
  allowPositionals: true,
  options: {
    app: { type: 'string' },
    version: { type: 'string' },
    out: { type: 'string', default: 'release-figures.json' },
    port: { type: 'string', default: '9333' },
    settle: { type: 'string', default: '20' },
    'fresh-profile': { type: 'boolean', default: false }
  }
})
if (!options.app || !options.version || !options['fresh-profile']) {
  console.error(
    'usage: measure-release.mjs --app <executable> --version <version> --fresh-profile\n' +
      '--fresh-profile says this home has no Ceruden data you care about: the run adds a project and chats to it.'
  )
  process.exit(2)
}

const settleMs = Number(options.settle) * 1000
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const quantile = (values, q) => {
  const sorted = values.toSorted((a, b) => a - b)
  return Math.round(sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * q))])
}
const summary = (values) => ({ median: quantile(values, 0.5), runs: values.map(Math.round) })

const project = path.join(homedir(), 'release-figures-project')
createProject(project)

const model = await startStandInModel()
let running
const screenshot = (name) =>
  running?.page
    .screenshot({ path: options.out.replace(/\.json$/, `-${name}.png`), timeout: 5000 })
    .catch(() => {})
const launch = async () => {
  running = await launchApp({
    executable: options.app,
    args: appArgs,
    port: options.port,
    failurePicture: options.out.replace(/\.json$/, '-failed.png'),
    env: {
      ...process.env,
      ANTHROPIC_BASE_URL: model.url,
      ANTHROPIC_API_KEY: 'sk-ant-api03-placeholder',
      // Off CI the window stays hidden, so a run never takes the screen.
      ...(process.env.CI ? {} : { CERUDEN_BACKGROUND_LAUNCH: '1' })
    }
  })
  return running
}

process.on('exit', () => running && stopTree(running.pid))
async function measure() {
  const first = await launch()
  await setUp(first.page, project)
  await sleep(3000)
  await first.quit()

  const launches = []
  let app
  for (let run = 0; run < LAUNCHES; run += 1) {
    await app?.quit()
    await sleep(1500)
    app = await launch()
    launches.push(app.readyMs)
    await sleep(1000)
  }
  const { page, pid } = app
  await page.getByText('release-figures-project').first().click()
  await sleep(settleMs)
  const atRest = readFootprint(pid)

  const newChat = []
  const firstWord = []
  for (let chat = 0; chat < CHATS; chat += 1) {
    newChat.push(await openChat(page))
    firstWord.push(await sayHi(page))
    await sleep(800)
  }
  await sleep(settleMs)
  const withChats = readFootprint(pid)

  for (let chat = 0; chat < CHATS; chat += 1) {
    await openChat(page)
    await askForLongReply(page)
  }
  await sleep(2000)
  const delays = await typingDelays(page, KEYS)
  const streaming = readFootprint(pid)
  await screenshot('streaming')

  return {
    version: options.version,
    measuredAt: new Date().toISOString(),
    machine: {
      platform: `${process.platform}-${process.arch}`,
      system: release(),
      processor: cpus()[0].model,
      cores: cpus().length,
      memoryGb: Math.round(totalmem() / 1024 ** 3)
    },
    launchMs: { firstEver: Math.round(first.readyMs), ...summary(launches) },
    newChatMs: summary(newChat),
    firstWordMs: summary(firstWord),
    typingWithFiveStreamsMs: { median: quantile(delays, 0.5), p95: quantile(delays, 0.95) },
    memory: { atRest, fiveIdleChats: withChats, fiveStreaming: streaming }
  }
}

try {
  const figures = await measure()
  writeFileSync(options.out, `${JSON.stringify(figures, null, 2)}\n`)
  console.log(JSON.stringify(figures, null, 2))
} catch (error) {
  console.error(error)
  await screenshot('failed')
  process.exitCode = 1
} finally {
  await running?.quit()
  model.close()
}
