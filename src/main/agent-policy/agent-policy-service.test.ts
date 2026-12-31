import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { ServerResponse } from 'node:http'
import { afterEach, describe, expect, it } from 'vitest'
import { gateRelayToolCalls } from '../bots/tool-relay/bot-tool-relay-policy-gate'
import { DEFAULT_POLICY } from '../../shared/agent-policy/agent-action-policy'
import { BotToolRelay } from '../bots/tool-relay/bot-tool-relay'
import * as z from 'zod'
import { AgentApprovals } from './agent-approvals'
import { AgentAuditLog } from './agent-audit-log'
import { AgentPolicyService } from './agent-policy-service'
import { AgentPolicyStore } from './agent-policy-store'

const dirs: string[] = []
afterEach(() => {
  for (const dir of dirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true })
  }
})

function service(): { svc: AgentPolicyService; dir: string } {
  const dir = mkdtempSync(join(tmpdir(), 'agent-policy-'))
  dirs.push(dir)
  const at = () => dir
  return {
    dir,
    svc: new AgentPolicyService(
      new AgentPolicyStore(at),
      new AgentApprovals(at),
      new AgentAuditLog(at)
    )
  }
}

const HeldReply = z.object({
  id: z.number(),
  error: z.object({ data: z.object({ approvalId: z.string() }) })
})

type FakeResponse = ServerResponse & { status: number; sent: string }

function fakeResponse(): FakeResponse {
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the gate only calls writeHead and end, both set here.
  const res = {
    status: 0,
    sent: '',
    writeHead: (status: number) => {
      res.status = status
      return res
    },
    end: (chunk?: string) => {
      res.sent = chunk ?? ''
      return res
    }
  } as FakeResponse
  return res
}

const callBody = (name: string, args: unknown, id = 1) =>
  Buffer.from(
    JSON.stringify({ jsonrpc: '2.0', id, method: 'tools/call', params: { name, arguments: args } })
  )

describe('agent approval policy at the relay', () => {
  it('lets everything through and records nothing while the policy is off', async () => {
    const { svc, dir } = service()
    const res = fakeResponse()
    const base = { agentId: 'bot-a', integration: 'notion' }
    const check = (c: Parameters<AgentPolicyService['checkToolCall']>[0]) => svc.checkToolCall(c)
    expect(await gateRelayToolCalls(callBody('delete_page', { id: 1 }), res, base, check)).toBe(
      false
    )
    expect(() => readFileSync(join(dir, 'audit.jsonl'), 'utf8')).toThrow()
  })

  it('ends an hour-long approval, and never widens a rule whose scope is damaged', async () => {
    const { dir } = service()
    let now = 1_000_000
    const at = () => dir
    const svc = new AgentPolicyService(
      new AgentPolicyStore(at),
      new AgentApprovals(at),
      new AgentAuditLog(at),
      undefined,
      () => now
    )
    writeFileSync(
      join(dir, 'policy.json'),
      JSON.stringify({ enabled: true, rules: [{ id: 'x', agentId: 7, effect: 'allow' }] })
    )
    const call = { agentId: 'bot-a', integration: 'db', tool: 'create_row' }
    const held = await svc.checkToolCall({ ...call, args: { v: 1 } })
    if (held.effect !== 'ask') {
      throw new Error(`expected the call to be held, got ${held.effect}`)
    }
    await svc.approve(held.approvalId, 'hour')
    now += 59 * 60_000
    expect((await svc.checkToolCall({ ...call, args: { v: 2 } })).effect).toBe('allow')
    now += 60_000
    expect((await svc.checkToolCall({ ...call, args: { v: 2 } })).effect).toBe('ask')
  })

  it('stays on when the rules file is damaged', async () => {
    const { svc, dir } = service()
    writeFileSync(join(dir, 'policy.json'), '{"enabled": tr')
    const base = { agentId: 'bot-a', integration: 'db' }
    const check = (c: Parameters<AgentPolicyService['checkToolCall']>[0]) => svc.checkToolCall(c)
    expect(
      await gateRelayToolCalls(callBody('create_row', { v: 1 }), fakeResponse(), base, check)
    ).toBe(true)
    expect((await svc.approvals.list())[0]?.argsPreview).toContain('"v": 1')
  })

  it('holds a write, runs it once after approval, blocks denials, and keeps an intact chain', async () => {
    const { svc, dir } = service()
    writeFileSync(
      join(dir, 'policy.json'),
      JSON.stringify({
        enabled: true,
        rules: [{ id: 'no-drops', action: 'drop_table', effect: 'deny' }]
      })
    )
    const base = { agentId: 'bot-a', integration: 'db' }
    const check = (c: Parameters<AgentPolicyService['checkToolCall']>[0]) => svc.checkToolCall(c)

    const read = fakeResponse()
    expect(await gateRelayToolCalls(callBody('list_tables', {}), read, base, check)).toBe(false)

    const held = fakeResponse()
    expect(await gateRelayToolCalls(callBody('create_row', { v: 1 }, 7), held, base, check)).toBe(
      true
    )
    const heldError = HeldReply.parse(JSON.parse(held.sent))
    expect(heldError.id).toBe(7)

    await svc.approve(heldError.error.data.approvalId, 'once')
    expect(
      await gateRelayToolCalls(callBody('create_row', { v: 1 }), fakeResponse(), base, check)
    ).toBe(false)
    // The pass is spent: the same call asks again, and a different call never rode on it.
    expect(
      await gateRelayToolCalls(callBody('create_row', { v: 1 }), fakeResponse(), base, check)
    ).toBe(true)

    const denied = fakeResponse()
    expect(await gateRelayToolCalls(callBody('drop_table', {}), denied, base, check)).toBe(true)
    expect(denied.sent).toContain('Blocked by your approval policy')

    const audit = await svc.audit.verify()
    expect(audit).toMatchObject({ ok: true, brokenAt: null })
    expect(audit.entries).toBeGreaterThanOrEqual(5)
    expect(readFileSync(join(dir, 'audit.jsonl'), 'utf8')).not.toContain('"v":1')

    const lines = readFileSync(join(dir, 'audit.jsonl'), 'utf8').trim().split('\n')
    lines[1] = lines[1]!
      .replace('"forwarded"', '"blocked"')
      .replace('"held-for-approval"', '"forwarded"')
    writeFileSync(join(dir, 'audit.jsonl'), `${lines.join('\n')}\n`)
    expect((await new AgentAuditLog(() => dir).verify()).ok).toBe(false)
  })

  it('keeps a held call from the real server until it is approved, over the relay', async () => {
    const { svc } = service()
    await svc.store.write({ enabled: true, rules: [], defaults: DEFAULT_POLICY })
    const sent: string[] = []
    const relay = new BotToolRelay(
      async (_url, init) => {
        sent.push(await new Response(init.body).text())
        return Response.json({ jsonrpc: '2.0', id: 1, result: { ok: true } })
      },
      async () => ({
        kind: 'ready',
        url: 'https://notes.example/mcp',
        headers: {},
        session: 's'
      }),
      undefined,
      (check) => svc.checkToolCall(check)
    )
    try {
      const { origin, token } = await relay.grant('bot-a', { bot: '/bots/a' })
      const send = async (): Promise<unknown> => {
        const reply = await fetch(`${origin}/bot-tools/cred-notes/mcp`, {
          method: 'POST',
          headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
          body: callBody('delete_page', { id: 'p1' })
        })
        return reply.json()
      }
      const held = HeldReply.parse(await send())
      expect(sent).toHaveLength(0)
      await svc.approve(held.error.data.approvalId, 'once')
      expect(await send()).toMatchObject({ result: { ok: true } })
      expect(sent).toHaveLength(1)
    } finally {
      relay.close()
    }
  })
})
