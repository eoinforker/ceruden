#!/usr/bin/env node
// Leaves the app alone until it settles, then records what its main process holds before and after a full clean-up.
import { execFileSync, spawn } from 'node:child_process'
import { writeFileSync } from 'node:fs'
import path from 'node:path'
import { stopTree } from './process-footprint.mjs'

const [out] = process.argv.slice(2)
const PORT = 9379
const SETTLE_MS = 80_000
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

const app = spawn('/Applications/Ceruden.app/Contents/MacOS/Ceruden', [`--inspect=${PORT}`], {
  stdio: 'ignore'
})
const steps = []
try {
  await sleep(SETTLE_MS)
  steps.push({ at: 'settled', footprint: footprint() })
  const { send, threads } = await connect()
  steps.push({ at: 'connected', footprint: footprint(), heap: await heap(send), threads })
  save('rest-before.txt', 'vmmap', ['-summary', String(app.pid)])
  await send('HeapProfiler.collectGarbage')
  await sleep(5000)
  steps.push({ at: 'cleaned', footprint: footprint(), heap: await heap(send) })
  save('rest-after.txt', 'vmmap', ['-summary', String(app.pid)])
} catch (error) {
  steps.push({ failed: String(error).slice(0, 500) })
}
writeFileSync(path.join(out, 'rest.json'), JSON.stringify(steps, null, 1))
stopTree(app.pid)
process.exit()

function footprint() {
  return execFileSync('footprint', ['-p', String(app.pid)], { encoding: 'utf8' })
}

function save(name, command, args) {
  writeFileSync(path.join(out, name), execFileSync(command, args, { encoding: 'utf8' }))
}

async function heap(send) {
  const expression = `(() => {
    const v8 = process.getBuiltinModule('v8')
    return JSON.stringify({ ...v8.getHeapStatistics(), spaces: v8.getHeapSpaceStatistics() })
  })()`
  const { result } = await send('Runtime.evaluate', { expression, returnByValue: true })
  return JSON.parse(result.value)
}

async function connect() {
  const [target] = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json()
  const socket = new WebSocket(target.webSocketDebuggerUrl)
  await new Promise((resolve, reject) => {
    socket.onopen = resolve
    socket.onerror = reject
  })
  const waiting = new Map()
  const threads = []
  socket.onmessage = ({ data }) => {
    const { id, method, params, result } = JSON.parse(data)
    if (method === 'NodeWorker.attachedToWorker') {
      threads.push(path.basename(params.workerInfo.url))
    }
    waiting.get(id)?.(result)
    waiting.delete(id)
  }
  let calls = 0
  const send = (method, params = {}) =>
    new Promise((resolve) => {
      waiting.set(++calls, resolve)
      socket.send(JSON.stringify({ id: calls, method, params }))
    })
  await send('NodeWorker.enable', { waitForDebuggerOnStart: false })
  return { send, threads }
}
