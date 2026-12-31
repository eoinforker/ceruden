#!/usr/bin/env node
// Sets up Ceruden's fast window as the suite's starting point, and checks every place on screen the suite will use.
import { execFile, execFileSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import path from 'node:path'
import { promisify } from 'node:util'
import { ask, CERUDEN_DATA } from './ask-engine.mjs'
import {
  boxNear,
  MESSAGES,
  NEWEST_CHAT,
  oneAppProfile,
  OPENED,
  SECOND_CHAT,
  TIMED
} from './one-app-profile.mjs'
import { createProject } from './scratch-project.mjs'
import { startStandInModel } from './stand-in-model.mjs'
import { helperOf, SEED } from './suite-places.mjs'

const [suite, pictures] = process.argv.slice(2)
const helper = helperOf(suite)
// Where the suite puts the project it times this app in.
const project = path.join(homedir(), 'arena/ceruden')
const run = promisify(execFile)
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const rect = ({ x, y, w, h }) => [x, y, w, h].map(Math.round).join(',')

if (!existsSync(project)) {
  createProject(project)
}
const model = await startStandInModel()
execFileSync('launchctl', ['setenv', 'ANTHROPIC_BASE_URL', model.url])
try {
  await open()
  await until(
    () => ask('repo.add', { path: project, kind: 'git' }),
    30_000,
    'the project was not added'
  )
  // The chats the suite presses sit where they do with one project, and Ceruden starts with one called Home.
  const { repos } = (await ask('repo.list')).result
  for (const { id, path: where } of repos.filter((repo) => repo.path !== project)) {
    if (!(await ask('repo.rm', { repo: `id:${id}` }))) {
      throw new Error(`could not take away ${where}`)
    }
  }
  const access = { type: 'permission', choice: 'full-access' }
  await until(() => ask('settings.mutateAgentLaunch', access), 10_000, 'full access was not saved')
  await until(
    () => ask('settings.mutateAgentLaunch', { type: 'default', agent: 'claude' }),
    10_000,
    'the agent was not saved'
  )
  await sleep(3000)
  await quit()
  mkdirSync(path.dirname(SEED), { recursive: true })
  cpSync(CERUDEN_DATA, SEED, {
    recursive: true,
    filter: (file) => !/Singleton|\.sock$|ceruden-runtime\.json$/.test(file)
  })

  await open()
  await act('window', '--pid', pid(), '--size', `${OPENED.w}x${OPENED.h}`, '--front')
  await sleep(1500)
  const launchComposerRect = await typedLine('opened', OPENED)
  await act('window', '--pid', pid(), '--size', `${TIMED.w}x${TIMED.h}`, '--front')
  await sleep(1500)
  const composerRect = await typedLine('new-chat', TIMED)
  await say('older greeting')
  await sleep(1500)
  const activeComposerRect = await typedLine('chat', TIMED)
  await act('keys', '--pid', pid(), '--combo', 'cmd+n')
  await sleep(1500)
  await say('newer greeting')
  await sleep(1500)
  await shows('older', [{ kind: 'click', point: SECOND_CHAT }])
  await shows('newer', [{ kind: 'click', point: NEWEST_CHAT }])
  await picture('chats')

  const measured = { launchComposerRect, composerRect, activeComposerRect }
  console.log(JSON.stringify(measured))
  const { APP_VERSION: version, APP_SHA256: bundleSha256 } = process.env
  const profile = oneAppProfile({ version, bundleSha256, measured })
  const file = path.join(suite, 'bench/adapters/profiles/ceruden.json')
  writeFileSync(file, `${JSON.stringify(profile, null, 2)}\n`)
} catch (error) {
  await picture('prepare-failed')
  throw error
} finally {
  execFileSync('launchctl', ['unsetenv', 'ANTHROPIC_BASE_URL'])
  model.close()
  await quit()
}

/** Types into the message box and returns the line it landed on, with room for the caret and a taller letter. */
async function typedLine(name, size) {
  const near = boxNear(size)
  await picture(name)
  const looking = ['--pid', pid(), '--search', rect(near), '--text', 'lantern']
  let found
  // The suite cannot read so small a cut-out on this screen; that the words arrive shows in the answers to them.
  const landed = () => found?.rect && found.rect.h <= 30 && found.rect.x - near.x <= 40
  for (let look = 1; look <= 3 && !landed(); look++) {
    // A window with nothing moving may give the Mac's recorder no picture at first.
    const looked = act('probe-region', ...looking).catch((error) => ({ error: error.message }))
    await sleep(600)
    await picture(`${name}-typing-${look}`)
    found = await looked
    console.log(`${name}, look ${look}: ${JSON.stringify(found)}`)
    await sleep(700)
  }
  if (!landed()) {
    throw new Error(`no typed line in the message box of ${name}: ${JSON.stringify(found)}`)
  }
  await sleep(500)
  const middle = Math.round(found.rect.y + found.rect.h / 2)
  const x = Math.round(found.rect.x) - 8
  return { x, y: middle - 18, w: Math.round(near.x + near.w - 30) - x, h: 36 }
}

/** The stand-in model answers "Hello." to anything. */
function say(text) {
  return shows('Hello', [{ kind: 'type', text }, { kind: 'enter' }])
}

async function shows(text, triggers) {
  const where = ['--pid', pid(), '--region', rect(MESSAGES), '--timeout-s', 30]
  const found = await act(
    'watch',
    ...where,
    '--text',
    text,
    '--triggers',
    JSON.stringify(triggers),
    '--frames',
    path.join(pictures, 'watch.json')
  )
  if (found.timed_out !== false) {
    throw new Error(`"${text}" did not show: ${JSON.stringify(found)}`)
  }
}

async function act(...args) {
  try {
    const { stdout } = await run(helper, args.map(String), { encoding: 'utf8', timeout: 60_000 })
    return JSON.parse(stdout.trim().split('\n').at(-1) || '{}')
  } catch (error) {
    throw new Error(`${args[0]}: ${error.stdout || error.message}`)
  }
}

async function open() {
  execFileSync('open', ['-a', '/Applications/Ceruden.app'])
  await until(() => pid(), 30_000, 'the fast window did not open')
  await until(() => ask('repo.list'), 60_000, 'nothing answered behind the window')
  await sleep(4000)
}

async function quit() {
  const running = pid()
  if (running) {
    process.kill(running, 'SIGTERM')
  }
  await until(() => !pid() && !behind(), 20_000, 'Ceruden did not close')
}

function pid() {
  return found('-x', 'ceruden-chat-window')
}

function behind() {
  return found('-f', 'MacOS/Ceruden .*--behind-fast-window')
}

function found(...by) {
  try {
    return Number(execFileSync('pgrep', by, { encoding: 'utf8' }).split('\n')[0]) || 0
  } catch {
    return 0
  }
}

async function picture(name) {
  execFileSync('screencapture', ['-x', path.join(pictures, `${name}.png`)])
}

async function until(done, ms, words) {
  const end = Date.now() + ms
  while (Date.now() < end) {
    if (await done()) {
      return
    }
    await sleep(200)
  }
  throw new Error(words)
}
