// End-to-end E2EE WebSocket tests for account-free role-based team invites on CerudenRuntimeRpcServer.
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import WebSocket from 'ws'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createPairedE2EEClientHandshake } from '../../../../shared/remote-runtime/e2ee/paired-e2ee-client-handshake'
import { NODE_PAIRED_E2EE_PRIMITIVES } from '../../../../shared/remote-runtime/e2ee/node/paired-e2ee-node-primitives'
import { decodePairingOffer } from '../../../../shared/remote-runtime/pairing/pairing'
import type { Bot } from '../../../../shared/bot-types'
import { CerudenRuntimeService } from '../../ceruden-runtime'
import { CerudenRuntimeRpcServer } from './runtime-rpc'

vi.mock('../../../bots/team-share/team-sharing-switch', () => ({
  teamSharingOn: () => false,
  onTeamSharingSwitched: () => () => {}
}))

const cleanups: (() => Promise<void> | void)[] = []

afterEach(async () => {
  for (const fn of cleanups.splice(0).toReversed()) {
    await fn()
  }
})

const makeBot = (id: string, name: string): Bot => ({
  id,
  name,
  hostId: 'local',
  folder: id,
  folderWorkspaceId: `home-${id}`,
  agent: 'claude',
  avatar: null,
  paused: false,
  notifications: { needsPermission: false, taskComplete: false, couldNotFinish: false },
  members: [],
  slack: null,
  linear: null,
  github: null,
  chatSessionId: null,
  createdAt: 1,
  updatedAt: 1
})

async function connectE2EEClient(args: {
  endpoint: string
  hostPublicKeyB64: string
  deviceToken: string
}): Promise<{
  ws: WebSocket
  call: (
    method: string,
    params?: unknown
  ) => Promise<{ ok: boolean; result?: unknown; error?: { code: string; message: string } }>
  closed: Promise<number>
}> {
  const handshake = createPairedE2EEClientHandshake({
    primitives: NODE_PAIRED_E2EE_PRIMITIVES,
    hostPublicKeyB64: args.hostPublicKeyB64,
    framing: 'v2',
    transport: 'direct'
  })
  const ws = new WebSocket(args.endpoint)
  cleanups.push(() => {
    if (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING) {
      ws.terminate()
    }
  })
  const closed = new Promise<number>((resolve) => {
    ws.once('close', (code) => resolve(code))
  })
  const pending = new Map<string, (msg: unknown) => void>()
  let seq = 0
  let stage: 'hello' | 'auth' | 'ready' = 'hello'

  await new Promise<void>((resolve, reject) => {
    ws.once('error', reject)
    ws.once('open', () => {
      ws.send(handshake.helloText())
    })
    ws.on('message', (data) => {
      const text = typeof data === 'string' ? data : data.toString('utf8')
      if (stage === 'hello') {
        const verdict = handshake.acceptReadyText(text)
        if (verdict !== 'accepted') {
          reject(new Error(`ready_rejected:${verdict}`))
          return
        }
        stage = 'auth'
        void handshake
          .sealAuth({ kind: 'token', deviceToken: args.deviceToken })
          .then((frame) => ws.send(frame), reject)
        return
      }
      const decrypted = handshake.channel.openText(text)
      if (!decrypted) {
        return
      }
      if (stage === 'auth') {
        const reply = handshake.classifyAuthReply(decrypted)
        if (reply.kind === 'authenticated') {
          stage = 'ready'
          resolve()
        } else if (reply.kind === 'rejected') {
          reject(new Error(`auth_rejected:${reply.errorCode}`))
        }
        return
      }
      const parsed: unknown = JSON.parse(decrypted)
      const parsedId =
        parsed && typeof parsed === 'object' && 'id' in parsed && typeof parsed.id === 'string'
          ? parsed.id
          : null
      if (parsedId && pending.has(parsedId)) {
        const cb = pending.get(parsedId)!
        pending.delete(parsedId)
        cb(parsed)
      }
    })
    ws.once('close', (code) => {
      if (stage !== 'ready') {
        reject(new Error(`closed_before_auth:${code}`))
      }
    })
  })

  return {
    ws,
    closed,
    call: (method, params) =>
      new Promise((resolve, reject) => {
        const id = `req-${++seq}`
        pending.set(id, (msg) => resolve(parseRpcReply(msg)))
        ws.once('close', () => {
          if (pending.delete(id)) {
            reject(new Error('socket_closed'))
          }
        })
        ws.send(
          handshake.channel.sealText(
            JSON.stringify({ id, method, params, deviceToken: args.deviceToken })
          )
        )
      })
  }
}

function parseRpcReply(msg: unknown) {
  const obj = msg && typeof msg === 'object' ? msg : null
  const rawErr =
    obj && 'error' in obj && obj.error && typeof obj.error === 'object' ? obj.error : null
  return {
    ok: Boolean(obj && 'ok' in obj && obj.ok === true),
    result: obj && 'result' in obj ? obj.result : undefined,
    error:
      rawErr &&
      'code' in rawErr &&
      typeof rawErr.code === 'string' &&
      'message' in rawErr &&
      typeof rawErr.message === 'string'
        ? { code: rawErr.code, message: rawErr.message }
        : undefined
  }
}

function readTeamInviteSession(result: unknown) {
  const session =
    result &&
    typeof result === 'object' &&
    'teamInviteSession' in result &&
    result.teamInviteSession &&
    typeof result.teamInviteSession === 'object'
      ? result.teamInviteSession
      : null
  if (!session) {
    return null
  }
  return {
    role: 'role' in session ? session.role : undefined,
    botId: 'botId' in session ? session.botId : undefined,
    botName: 'botName' in session ? session.botName : undefined
  }
}

async function startTestServer() {
  const userDataPath = mkdtempSync(join(tmpdir(), 'ceruden-rpc-team-invites-'))
  const runtime = new CerudenRuntimeService()
  vi.spyOn(runtime.bots, 'list').mockReturnValue([makeBot('bot-1', 'Atlas')])
  const server = new CerudenRuntimeRpcServer({
    runtime,
    userDataPath,
    enableWebSocket: true,
    wsPort: 0,
    pinnedBindHost: '127.0.0.1',
    webClientRoot: userDataPath
  })
  await server.start()
  cleanups.push(async () => {
    await server.stop()
    rmSync(userDataPath, { recursive: true, force: true })
  })
  return { server, runtime }
}

describe('CerudenRuntimeRpcServer account-free team invites', () => {
  it('redeems a single-use viewer invite without Cloud sharing, blocks mutations, and drops socket on revoke', async () => {
    const { server } = await startTestServer()
    const created = await server.createTeamInvite({
      botId: 'bot-1',
      role: 'viewer',
      expiryPreset: '24h',
      singleUse: true,
      relay: false
    })
    expect(created.webClientUrl).toContain('/web-index.html#pairing=')
    const decoded = decodePairingOffer(created.pairingUrl)
    expect(decoded.teamInvite).toEqual({ botId: 'bot-1', role: 'viewer', botName: 'Atlas' })

    const client = await connectE2EEClient({
      endpoint: decoded.endpoint,
      hostPublicKeyB64: decoded.publicKeyB64,
      deviceToken: decoded.deviceToken
    })

    // Second client attempting to redeem the same single-use invite token is rejected.
    await expect(
      connectE2EEClient({
        endpoint: decoded.endpoint,
        hostPublicKeyB64: decoded.publicKeyB64,
        deviceToken: decoded.deviceToken
      })
    ).rejects.toThrow()

    // Viewer can read status.get (stamped with authoritative role) and bots.list.
    const status = await client.call('status.get', {})
    expect(status.ok).toBe(true)
    const session = readTeamInviteSession(status.result)
    expect(session?.role).toBe('viewer')
    expect(session?.botId).toBe('bot-1')
    expect(session?.botName).toBe('Atlas')

    const bots = await client.call('bots.list', {})
    expect(bots.ok).toBe(true)

    // Viewer is strictly blocked from chat sends, approvals, terminal writes, file writes, and invite admin.
    for (const method of [
      'agentSession.send',
      'agentSession.respondToApproval',
      'terminal.send',
      'files.write',
      'bots.teamInvites.create'
    ]) {
      const res = await client.call(method, {})
      expect(res.ok, `viewer must be forbidden from ${method}`).toBe(false)
      expect(res.error?.code).toBe('forbidden')
    }

    // Revoking the invite immediately drops the active redeemed viewer socket.
    const listed = server.listTeamInvites('bot-1')
    expect(listed.members).toHaveLength(1)
    await server.revokeTeamInvite('bot-1', created.invite.inviteId)
    await expect(client.closed).resolves.toBeTypeOf('number')
  })

  it('enforces chats role boundaries and revokes a single member immediately', async () => {
    const { server } = await startTestServer()
    const created = await server.createTeamInvite({
      botId: 'bot-1',
      role: 'chats',
      expiryPreset: '1h',
      singleUse: false,
      relay: false
    })
    const decoded = decodePairingOffer(created.pairingUrl)
    const client = await connectE2EEClient({
      endpoint: decoded.endpoint,
      hostPublicKeyB64: decoded.publicKeyB64,
      deviceToken: decoded.deviceToken
    })

    const status = await client.call('status.get', {})
    expect(status.ok).toBe(true)
    expect(readTeamInviteSession(status.result)?.role).toBe('chats')

    // Chats role cannot invoke workspace/terminal/file mutation RPCs.
    const termSend = await client.call('terminal.send', {})
    expect(termSend.ok).toBe(false)
    expect(termSend.error?.code).toBe('forbidden')

    const filesWrite = await client.call('files.write', {})
    expect(filesWrite.ok).toBe(false)
    expect(filesWrite.error?.code).toBe('forbidden')

    const memberId = server.listTeamInvites('bot-1').members[0]!.memberId
    await server.revokeTeamInviteMember('bot-1', memberId)
    await expect(client.closed).resolves.toBeTypeOf('number')
  })
})
