#!/usr/bin/env node
// Sets Ceruden up as a person would, saves that as the suite's starting point, and measures where things sit on screen.
import { execFileSync } from 'node:child_process'
import { cpSync, mkdirSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import path from 'node:path'
import { launchApp, openChat, sayHi, setUp } from './app-driver.mjs'
import { createProject } from './scratch-project.mjs'
import { startStandInModel } from './stand-in-model.mjs'
import { suiteProfile } from './suite-profile.mjs'

const [suite, pictures] = process.argv.slice(2)
const helper = path.join(suite, 'bench/native/bin/ademark-native')
const data = 'Library/Application Support/ceruden'
const project = path.join(homedir(), 'speed-practice-project')
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
createProject(project)

const model = await startStandInModel()
const launch = () =>
  launchApp({
    executable: '/Applications/Ceruden.app/Contents/MacOS/Ceruden',
    args: [],
    port: 9377,
    failurePicture: path.join(pictures, 'prepare-failed.png'),
    env: { ...process.env, ANTHROPIC_BASE_URL: model.url }
  })

const first = await launch()
await setUp(first.page, project)
await sleep(3000)
await first.quit()
const seed = path.join(homedir(), 'ademark-private/seeds/ceruden/home', data)
mkdirSync(path.dirname(seed), { recursive: true })
cpSync(path.join(homedir(), data), seed, {
  recursive: true,
  filter: (file) => !/Singleton|\.sock$/.test(file)
})

const app = await launch()
try {
  execFileSync(helper, ['window', '--pid', String(app.pid), '--size', '1600x1000', '--front'], {
    stdio: 'inherit'
  })
  await app.page.getByText('speed-practice-project').first().click()
  await sleep(1500)
  await openChat(app.page)
  await sleep(1000)
  const composerRect = await messageBox(app.page)
  await app.page.screenshot({ path: path.join(pictures, 'new-chat.png') })
  await sayHi(app.page)
  await sleep(1500)
  const activeComposerRect = await messageBox(app.page)
  await app.page.screenshot({ path: path.join(pictures, 'chat.png') })
  const size = await app.page.evaluate(() => [innerWidth, innerHeight, outerWidth, outerHeight])
  const threadRect = {
    x: activeComposerRect.x - 10,
    y: 90,
    w: activeComposerRect.w + 20,
    h: activeComposerRect.y - 120
  }
  const measured = { composerRect, activeComposerRect, threadRect }
  console.log(JSON.stringify({ size, measured }))
  const profile = suiteProfile({
    version: process.env.APP_VERSION,
    bundleSha256: process.env.APP_SHA256,
    measured
  })
  const file = path.join(suite, 'bench/adapters/profiles/ceruden.json')
  writeFileSync(file, `${JSON.stringify(profile, null, 2)}\n`)
} finally {
  await app.quit()
  model.close()
}

/** The message box being typed in, in window points, with room for a line that moves as it wraps. */
function messageBox(page) {
  return page.evaluate(() => {
    const box = document.activeElement.getBoundingClientRect()
    const titleBar = outerHeight - innerHeight
    const y = Math.max(0, Math.round(box.y) + titleBar - 10)
    return {
      x: Math.round(box.x),
      y,
      w: Math.round(box.width),
      h: Math.min(outerHeight - y, Math.round(box.height) + 20)
    }
  })
}
