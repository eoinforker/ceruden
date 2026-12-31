import { mkdtempSync, rmSync } from 'node:fs'
import { connect } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { holdLocalChatStream } from './local-chat-streams'
import { UnixSocketTransport } from './unix-socket-transport'

const frame = { ok: true, id: '1', result: { type: 'batch' }, _meta: { runtimeId: 'r' } } as const

it.skipIf(process.platform === 'win32')(
  'keeps a chat stream open until its client leaves, then releases it',
  async () => {
    const dir = mkdtempSync(join(tmpdir(), 'chat-stream-'))
    const endpoint = join(dir, 's.sock')
    const transport = new UnixSocketTransport({ endpoint, kind: 'unix' })
    let held = 0
    let signal: AbortSignal | undefined
    transport.onMessage(async (_message, reply, context) => {
      held += 1
      signal = context?.signal
      await holdLocalChatStream(signal, async (observe) => {
        for (let sent = 0; sent < 2; sent += 1) {
          reply(JSON.stringify(frame))
          observe(frame)
        }
      })
      held -= 1
    })
    await transport.start()
    try {
      const socket = connect(endpoint)
      let read = ''
      socket.on('data', (chunk) => (read += String(chunk)))
      socket.write('{"id":"1","method":"agentSession.subscribe","stream":true}\n')
      await expect.poll(() => read.split('\n').length).toBe(3)
      expect([held, signal?.aborted]).toEqual([1, false])
      socket.destroy()
      await expect.poll(() => held).toBe(0)
      expect(signal?.aborted).toBe(true)
    } finally {
      await transport.stop()
      rmSync(dir, { recursive: true })
    }
  }
)
