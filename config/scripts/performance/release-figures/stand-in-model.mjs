import http from 'node:http'

const LONG_REPLY_DELTAS = 1200
const LONG_REPLY_INTERVAL_MS = 30

/** A local model API, so a run measures the app: it answers "Hello." at once, or streams a long reply when asked to "STREAM". */
export async function startStandInModel() {
  const sizes = []
  const server = http.createServer((request, response) => {
    let body = ''
    request.on('data', (chunk) => (body += chunk))
    request.on('end', () => {
      if (!request.url.includes('/messages') || request.url.includes('count_tokens')) {
        return json(response, { input_tokens: 10 })
      }
      const message = JSON.parse(body)
      sizes.push(body.length)
      if (!message.stream) {
        return json(response, reply(message.model, [{ type: 'text', text: 'Hello.' }], 'end_turn'))
      }
      stream(response, message)
    })
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  return {
    url: `http://127.0.0.1:${server.address().port}`,
    requestCount: () => sizes.length,
    close: () => {
      server.closeAllConnections()
      server.close()
    }
  }
}

function json(response, value) {
  response.setHeader('content-type', 'application/json')
  response.end(JSON.stringify(value))
}

function reply(model, content, stopReason) {
  return {
    id: 'msg_local',
    type: 'message',
    role: 'assistant',
    model,
    content,
    stop_reason: stopReason,
    usage: { input_tokens: 1, output_tokens: 1 }
  }
}

function stream(response, message) {
  response.setHeader('content-type', 'text/event-stream')
  const send = (type, data) =>
    response.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`)
  const say = (text) =>
    send('content_block_delta', { index: 0, delta: { type: 'text_delta', text } })
  const finish = () => {
    send('content_block_stop', { index: 0 })
    send('message_delta', { delta: { stop_reason: 'end_turn' }, usage: { output_tokens: 2 } })
    send('message_stop', {})
    response.end()
  }
  send('message_start', { message: reply(message.model, [], null) })
  send('content_block_start', { index: 0, content_block: { type: 'text', text: '' } })
  // An agent can add notes of its own after what was typed.
  const answered = message.messages.findLastIndex(({ role }) => role === 'assistant')
  if (!JSON.stringify(message.messages.slice(answered + 1)).includes('STREAM')) {
    say('Hello.')
    return finish()
  }
  let sent = 0
  const timer = setInterval(() => {
    if (response.destroyed) {
      return clearInterval(timer)
    }
    sent += 1
    say(`Line ${sent} of a **long** answer with \`code\` in it. ${sent % 12 ? '' : '\n\n'}`)
    if (sent === LONG_REPLY_DELTAS) {
      clearInterval(timer)
      finish()
    }
  }, LONG_REPLY_INTERVAL_MS)
}
