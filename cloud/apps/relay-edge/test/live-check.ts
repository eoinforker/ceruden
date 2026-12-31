// Checks a running account-free relay end to end with the shipped desktop clients and a phone-like
// socket: key sign-in, assignment, invite, then bytes echoed both ways.
//   npx tsx test/live-check.ts https://relay-director.ceruden.com [KiB to send]
import { randomBytes } from 'node:crypto'
import { createHostKeyRelayAuthReader, hostKeyRelayIdentity } from '../../../../src/main/runtime/mobile-cloud-relay/authentication/relay-host-key-context'
import { RelayControlClient } from '../../../../src/main/runtime/mobile-cloud-relay/control-channel/relay-control-client'
import { createRelayControlSocket } from '../../../../src/main/runtime/mobile-cloud-relay/control-channel/relay-control-socket-factory'
import { exchangeRelayAuthorization, requestRelayAssignment } from '../../../../src/main/runtime/mobile-cloud-relay/director/relay-http-client'
import { CloudRelayTransport, createRelayDataSocket } from '../../../../src/main/runtime/rpc/transports/relay-transport'
import { newHost, waitFor } from './relay-clients'

const FRAME_BYTES = 256 * 1024
const director = process.argv[2]
const total = Number(process.argv[3] ?? 512) * 1024

const host = newHost()
const read = createHostKeyRelayAuthReader({ relayOrigin: director, keypair: host.keypair, fetch })
const { accessToken } = await read()
const keypair = host.keypair as never
const { relayToken } = await exchangeRelayAuthorization({ endpoint: `${director}/v1/desktop/auth/relay-token`, accessToken, keypair, fetch })
const { cellUrl, assignmentEpoch } = await requestRelayAssignment({ directorUrl: director, relayToken, relayHostId: host.relayHostId, fetch })

let transport: CloudRelayTransport | null = null
const control = new RelayControlClient({
  cellUrl,
  relayJwt: relayToken,
  relayHostId: host.relayHostId,
  assignmentEpoch,
  identity: hostKeyRelayIdentity(host.keypair.publicKey),
  keypair,
  appVersion: 'live-check',
  onConnectionOpen: (open) => void transport?.openConnection(open).catch((error) => console.error('attach', error)),
  onDrain: () => {},
  onClose: (code) => console.log(`computer closed ${code}`),
  createSocket: (url, token) => createRelayControlSocket(url, token)
})
const { generation } = await control.connect()
transport = new CloudRelayTransport({ cellUrl, relayHostId: host.relayHostId, generation })
transport.onMessage(((message: string | Uint8Array, reply: (r: string | Uint8Array) => void) => reply(message)) as never)

async function dial() {
  const { inviteToken } = await control.createInvite('live-check')
  const ws = createRelayDataSocket(`${cellUrl.replace(/^http/, 'ws')}/v1/connect/${host.relayHostId}`)
  const state = { hello: null as { ok?: boolean } | null, received: 0, closed: '' }
  ws.on('open', () => ws.send(JSON.stringify({ type: 'relay-auth', v: 1, mode: 'connect', credential: inviteToken })))
  ws.on('message', (raw: Buffer) => {
    if (state.hello) { state.received += raw.byteLength } else { state.hello = JSON.parse(raw.toString()) }
  })
  ws.on('close', (code, reason) => { state.closed = `${code} ${reason}` })
  ws.on('error', (error) => { state.closed ||= String(error) })
  await waitFor(() => state.hello !== null || state.closed !== '', 10_000)
  return { ws, state }
}

const { ws, state } = await dial()
console.log('phone hello', JSON.stringify(state.hello), state.closed)
const frame = randomBytes(FRAME_BYTES)
for (let sent = 0; sent < total && !state.closed; sent += FRAME_BYTES) {
  ws.send(frame)
  await waitFor(() => state.received >= sent + FRAME_BYTES || state.closed !== '', 10_000)
}
console.log(`echoed ${state.received} of ${total} bytes; phone closed: ${state.closed || 'no'}; computer connected: ${control.isLive()}`)
if (state.closed) { console.log('next phone:', (await dial()).state) }
process.exit(state.received >= total ? 0 : 1)
