#!/usr/bin/env node
// Starts the packed chat window on a throwaway Windows machine and proves that it talks to the engine it came with:
//   node config/scripts/chat-window/prove-on-windows.mjs <"Ceruden Chats.exe"> <folder for pictures>
import { execFileSync, spawn } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { connect } from 'node:net'
import { homedir } from 'node:os'
import path from 'node:path'
import { createProject } from '../performance/release-figures/scratch-project.mjs'
import { startStandInModel } from '../performance/release-figures/stand-in-model.mjs'

const [program, out] = process.argv.slice(2).map((one) => path.resolve(one))
const data = path.join(process.env.APPDATA, 'ceruden')
const project = path.join(homedir(), 'chat window project')
const proved = {}
let window = null

mkdirSync(out, { recursive: true })
createProject(project)
const model = await startStandInModel()

try {
  await open()
  proved.startsItsEngine = true
  proved.engineConsole = powershell(`(Get-Process -Id ${engine()}).MainWindowHandle`).trim()
  if (proved.engineConsole !== '0') {
    throw new Error('the engine has a window of its own')
  }
  picture('first-start')
  await until(() => call('repo.add', { path: project, kind: 'git' }), 30_000, 'no project')

  // Ended without a word, as in a crash.
  const first = engine()
  window.kill()
  await until(() => !runs(first), 30_000, 'its engine outlived the window')
  proved.engineStopsWithWindow = true

  await open()
  await sleep(6000)
  picture('project')
  keys('say hi{ENTER}')
  await until(() => model.requestCount() > 0, 90_000, 'the model was never asked')
  // The window writes this file itself, from what it read off the pipe.
  await until(() => JSON.stringify(last()?.chat ?? '').includes('Hello.'), 60_000, 'no reply')
  proved.reply = true
  await sleep(1000)
  picture('reply')

  keys('^`')
  await sleep(6000)
  keys('echo {%}OS{%} $env:OS{ENTER}')
  await until(terminalSaid, 30_000, 'no terminal')
  proved.terminal = true
  picture('terminal')

  const second = engine()
  powershell(`(Get-Process -Id ${window.pid}).CloseMainWindow()`)
  await until(() => window.exitCode !== null, 15_000, 'the window did not close')
  await until(() => !runs(second), 30_000, 'its engine outlived a closed window')
  proved.closes = true
} catch (error) {
  proved.error = String(error?.stack ?? error)
  process.exitCode = 1
  try {
    picture('failed')
  } catch {}
} finally {
  window?.kill()
  model.close()
  const log = path.join(data, 'logs/chat-window-engine.log')
  if (existsSync(log)) {
    copyFileSync(log, path.join(out, 'engine.log'))
  }
  writeFileSync(path.join(out, 'proved.json'), `${JSON.stringify(proved, null, 2)}\n`)
  console.log(JSON.stringify(proved, null, 2))
}

/** Opens the window and waits for the engine it starts to answer over the pipe. */
async function open() {
  const before = existsSync(metadata()) ? engine() : 0
  window = spawn(program, {
    cwd: homedir(),
    env: { ...process.env, ANTHROPIC_BASE_URL: model.url },
    stdio: 'ignore'
  })
  const answers = async () =>
    existsSync(metadata()) && engine() !== before && (await call('repo.list'))
  await until(answers, 120_000, 'the window did not start its engine')
}

function metadata() {
  return path.join(data, 'ceruden-runtime.json')
}

function runtime() {
  return JSON.parse(readFileSync(metadata(), 'utf8'))
}

function engine() {
  return runtime().pid
}

function runs(pid) {
  try {
    return process.kill(pid, 0)
  } catch {
    return false
  }
}

function last() {
  try {
    return JSON.parse(readFileSync(path.join(data, 'chat-window-last.json'), 'utf8'))
  } catch {
    return null
  }
}

async function terminalSaid() {
  const found = await call('terminal.list', { includePreview: true })
  // One of the two is spelled out, whichever shell this is.
  return found && JSON.stringify(found).includes('Windows_NT')
}

/** The answer to one question over the engine's pipe, or null. */
function call(method, params) {
  return new Promise((resolve) => {
    const { transports, authToken } = runtime()
    const socket = connect(transports.find((one) => one.kind === 'named-pipe').endpoint)
    const done = (answer) => {
      socket.destroy()
      resolve(answer)
    }
    let read = ''
    socket.setTimeout(20_000, () => done(null))
    socket.on('error', () => done(null))
    socket.on('close', () => done(null))
    socket.on('data', (chunk) => {
      read += String(chunk)
      const lines = read.split('\n')
      read = lines.pop()
      const answer = lines.map((line) => JSON.parse(line)).find((one) => one.id === '1')
      if (answer) {
        console.log(method, JSON.stringify(answer).slice(0, 300))
        done(answer.ok ? (answer.result ?? true) : null)
      }
    })
    socket.write(`${JSON.stringify({ id: '1', authToken, method, params })}\n`)
  })
}

function keys(words) {
  powershell(`$shell = New-Object -ComObject WScript.Shell
    if (-not $shell.AppActivate(${window.pid})) { throw 'the window is not there' }
    Start-Sleep -Milliseconds 700
    $shell.SendKeys('${words}')`)
}

function picture(name) {
  powershell(`Add-Type -AssemblyName System.Windows.Forms, System.Drawing
    $screen = [Windows.Forms.SystemInformation]::VirtualScreen
    $image = New-Object Drawing.Bitmap $screen.Width, $screen.Height
    [Drawing.Graphics]::FromImage($image).CopyFromScreen($screen.Location, [Drawing.Point]::Empty, $screen.Size)
    $image.Save('${path.join(out, `${name}.png`)}')`)
}

function powershell(script) {
  const command = `$ErrorActionPreference = 'Stop'\n${script}`
  return execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', command], {
    encoding: 'utf8'
  })
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

async function until(done, ms, words) {
  const end = Date.now() + ms
  let cause
  while (Date.now() < end) {
    try {
      if (await done()) {
        return
      }
    } catch (error) {
      // The engine may be writing what is being read.
      cause = error
    }
    await sleep(250)
  }
  throw new Error(words, { cause })
}
