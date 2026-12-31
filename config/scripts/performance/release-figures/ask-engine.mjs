import { existsSync, readFileSync } from 'node:fs'
import { connect } from 'node:net'
import { homedir } from 'node:os'
import path from 'node:path'

const settings =
  process.env.APPDATA ||
  (process.platform === 'darwin'
    ? path.join(homedir(), 'Library/Application Support')
    : process.env.XDG_CONFIG_HOME || path.join(homedir(), '.config'))
export const CERUDEN_DATA = path.join(settings, 'ceruden')
export const ENGINE_FILE = path.join(CERUDEN_DATA, 'ceruden-runtime.json')

/** Asks the running engine one thing on its own socket; null when nothing answers or it says no. */
export function ask(method, params) {
  if (!existsSync(ENGINE_FILE)) {
    return Promise.resolve(null)
  }
  return new Promise((resolve) => {
    const { transports, authToken } = JSON.parse(readFileSync(ENGINE_FILE, 'utf8'))
    const socket = connect(transports.find(({ kind }) => /^(unix|named-pipe)$/.test(kind)).endpoint)
    let read = ''
    socket.on('error', () => resolve(null))
    socket.on('close', () => resolve(null))
    socket.on('data', (chunk) => {
      read += String(chunk)
      const answer = read
        .split('\n')
        .slice(0, -1)
        .map((line) => JSON.parse(line))
        .find((one) => one.id === '1')
      if (answer) {
        resolve(answer.ok ? answer : null)
        socket.destroy()
      }
    })
    socket.write(`${JSON.stringify({ id: '1', authToken, method, params })}\n`)
  })
}
