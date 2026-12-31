import { mkdir, mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { claudeSessionSpend } from '../../claude-usage/claude-session-spend'

const ID = '11111111-1111-4111-8111-111111111111'

const reply = (id: string, minute: number, model = 'claude-sonnet-4-5') =>
  JSON.stringify({
    type: 'assistant',
    sessionId: ID,
    timestamp: new Date(Date.UTC(2026, 0, 1, 0, minute)).toISOString(),
    message: { id, model, usage: { input_tokens: 0, output_tokens: 100_000 } }
  })

const at = (minute: number) => Date.UTC(2026, 0, 1, 0, minute)

describe('what a Claude session cost', () => {
  it('counts each reply once, subagents included, and only inside the window', async () => {
    const root = await mkdtemp(join(tmpdir(), 'session-spend-'))
    await mkdir(join(root, 'project', ID, 'subagents'), { recursive: true })
    await writeFile(
      join(root, 'project', `${ID}.jsonl`),
      // The same reply is saved again as it grows.
      `${[reply('early', 0), reply('a', 5), reply('a', 5), reply('late', 30)].join('\n')}\n`
    )
    await writeFile(join(root, 'project', ID, 'subagents', 'agent-x.jsonl'), `${reply('b', 6)}\n`)

    const spend = (from: number, to: number | null) =>
      claudeSessionSpend({ sessions: [{ id: ID, from, to }] }, [root])
    // Sonnet 4.5 output is $15 a million, so each reply is $1.50.
    expect(await spend(at(1), at(10))).toEqual([{ found: true, costUsd: 3, unpriced: false }])
    expect(await spend(at(1), null)).toEqual([{ found: true, costUsd: 4.5, unpriced: false }])

    await writeFile(join(root, 'project', ID, 'subagents', 'agent-y.jsonl'), reply('c', 7, 'other'))
    expect(await spend(at(1), at(10))).toEqual([{ found: true, costUsd: 3, unpriced: true }])
    expect(
      await claudeSessionSpend({ sessions: [{ id: ID.replace('1', '2'), from: 0, to: null }] }, [
        root
      ])
    ).toEqual([{ found: false, costUsd: 0, unpriced: false }])
  })
})
