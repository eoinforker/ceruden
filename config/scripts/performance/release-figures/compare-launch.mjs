#!/usr/bin/env node
// Launches several packaged Cerudens in turns on one machine, so its speed can't favor either.
// Usage: compare-launch.mjs --out <file> [--trace <file>] <version>=<executable>...
// --trace saves one more launch of the last build, to open in Chrome's Performance panel.
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { parseArgs } from 'node:util'
import { launchApp, openChat, sayHi, setUp, typingAcceptedMs } from './app-driver.mjs'
import { stopTree } from './process-footprint.mjs'
import { createProject } from './scratch-project.mjs'
import { startStandInModel } from './stand-in-model.mjs'

const TRACE_SECONDS = 8
const TRACE_CATEGORIES =
  'v8,devtools.timeline,blink.user_timing,loading,disabled-by-default-v8.cpu_profiler'

const { values: options, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    out: { type: 'string', default: 'release-figures-launch.json' },
    port: { type: 'string', default: '9444' },
    rounds: { type: 'string', default: '8' },
    trace: { type: 'string' }
  }
})

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const model = await startStandInModel()
const root = mkdtempSync(path.join(tmpdir(), 'launch-'))
const project = path.join(root, `${path.basename(root)}-project`)
createProject(project)

const builds = positionals.map((entry) => {
  const [version, executable] = entry.split(/=(.*)/s)
  return { version, executable, profile: path.join(root, version), windowMs: [], typingMs: [] }
})

const failurePicture = options.out.replace(/\.json$/, '-failed.png')
let running
process.on('exit', () => running && stopTree(running.pid))
const launch = async (build, extraArgs = []) => {
  running = await launchApp({
    executable: build.executable,
    // macOS asks for a password before one unsigned build may read another's secrets.
    args: [`--user-data-dir=${build.profile}`, '--use-mock-keychain', ...extraArgs],
    port: options.port,
    failurePicture,
    env: {
      ...process.env,
      ANTHROPIC_BASE_URL: model.url,
      ANTHROPIC_API_KEY: 'sk-ant-api03-placeholder',
      ...(process.env.CI ? {} : { CERUDEN_BACKGROUND_LAUNCH: '1' })
    }
  })
  return running
}

try {
  for (const build of builds) {
    const first = await launch(build)
    await setUp(first.page, project)
    await sleep(2000)
    await first.quit()
    const second = await launch(build)
    await second.page.getByText(path.basename(project), { exact: true }).first().click()
    await sleep(3000)
    await openChat(second.page)
    await sayHi(second.page)
    await sleep(2000)
    await second.quit()
  }
  for (let round = 0; round < Number(options.rounds); round += 1) {
    for (const build of round % 2 ? builds.toReversed() : builds) {
      await sleep(1500)
      const app = await launch(build)
      build.windowMs.push(Math.round(app.readyMs))
      build.typingMs.push(Math.round(await typingAcceptedMs(app)))
      console.log(build.version, build.windowMs.at(-1), build.typingMs.at(-1))
      await sleep(1500)
      await app.quit()
    }
  }
  if (options.trace) {
    const app = await launch(builds.at(-1), [
      `--trace-startup=${TRACE_CATEGORIES}`,
      `--trace-startup-file=${path.resolve(options.trace)}`,
      `--trace-startup-duration=${TRACE_SECONDS}`,
      '--trace-startup-format=json'
    ])
    await sleep(TRACE_SECONDS * 1000 + 5000)
    await app.quit()
  }
  const median = (values) => values.toSorted((a, b) => a - b)[Math.floor(values.length / 2)]
  const result = builds.map(({ version, windowMs, typingMs }) => ({
    version,
    windowMs: { median: median(windowMs), runs: windowMs },
    typingAcceptedMs: { median: median(typingMs), runs: typingMs }
  }))
  writeFileSync(options.out, `${JSON.stringify(result, null, 2)}\n`)
  console.log(JSON.stringify(result, null, 2))
} catch (error) {
  console.error(error)
  await running?.page.screenshot({ path: failurePicture, timeout: 5000 }).catch(() => {})
  process.exitCode = 1
} finally {
  await running?.quit()
  model.close()
}
