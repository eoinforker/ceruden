import { describe, expect, it } from 'vitest'
import {
  unfinishedChat,
  unfinishedWorkspace,
  workspacesLeftBehind,
  type UnfinishedChatFacts
} from './unfinished-work'

const NOW = 1_800_000_000_000
const HOUR = 60 * 60 * 1000
const WORKSPACE = { name: 'shop', archived: false }

const chat = (facts: Partial<UnfinishedChatFacts> = {}): UnfinishedChatFacts => ({
  sessionId: 's1',
  name: 'Checkout',
  workspaceId: 'w1',
  lastTurn: { state: 'settled', outcome: 'failure', at: NOW - 2 * HOUR },
  createdAt: NOW - 3 * HOUR,
  open: false,
  working: false,
  managed: false,
  asked: false,
  usageLimited: false,
  ...facts
})
const reason = (facts: Partial<UnfinishedChatFacts>): string | undefined =>
  unfinishedChat(chat(facts), WORKSPACE, {}, NOW)?.reasons[0]?.code

describe('unfinished work', () => {
  it('says why a chat was left, and leaves finished and stopped ones alone', () => {
    const at = NOW - 2 * HOUR
    expect(reason({})).toBe('failed')
    expect(reason({ lastTurn: { state: 'open', at } })).toBe('cut-off')
    expect(reason({ lastTurn: { state: 'settled', outcome: 'interruption', at } })).toBe('cut-off')
    expect(reason({ asked: true })).toBe('question')
    expect(reason({ usageLimited: true })).toBe('usage-limit')
    expect(reason({ lastTurn: { state: 'settled', outcome: 'success', at } })).toBeUndefined()
    expect(reason({ lastTurn: { state: 'settled', outcome: 'cancellation', at } })).toBeUndefined()
  })

  it('leaves out chats that are working, looked after, archived, old or still on screen', () => {
    expect(reason({ working: true })).toBeUndefined()
    expect(reason({ managed: true })).toBeUndefined()
    expect(unfinishedChat(chat(), { ...WORKSPACE, archived: true }, {}, NOW)).toBeNull()
    expect(unfinishedChat(chat(), WORKSPACE, {}, NOW + 31 * 24 * HOUR)).toBeNull()
    expect(reason({ open: true, asked: true })).toBeUndefined()
    expect(reason({ open: true, lastTurn: { state: 'open', at: NOW - HOUR / 2 } })).toBeUndefined()
    expect(reason({ open: true })).toBe('failed')
  })

  it('keeps a dismissal only until something new happens', () => {
    const seen = unfinishedChat(chat(), WORKSPACE, {}, NOW)
    const dismissed = { [seen?.key ?? '']: seen?.fingerprint ?? '' }
    expect(unfinishedChat(chat(), WORKSPACE, dismissed, NOW)).toBeNull()
    const again = chat({ lastTurn: { state: 'settled', outcome: 'failure', at: NOW - HOUR } })
    expect(unfinishedChat(again, WORKSPACE, dismissed, NOW)).not.toBeNull()
  })

  it('asks git only about workspaces with no open or working chat', () => {
    expect(
      workspacesLeftBehind(
        [
          chat(),
          chat({ sessionId: 's2', workspaceId: 'w2' }),
          chat({ sessionId: 's3', workspaceId: 'w2', open: true }),
          chat({ sessionId: 's4', workspaceId: 'w3', working: true })
        ],
        NOW
      ).map((row) => row.workspaceId)
    ).toEqual(['w1'])
  })

  it('reports uncommitted files and commits that are only here', () => {
    const facts = { workspaceId: 'w1', name: 'shop', archived: false, at: NOW, uncommitted: 0 }
    expect(unfinishedWorkspace(facts, {})).toBeNull()
    expect(
      unfinishedWorkspace(
        { ...facts, uncommitted: 3, unpushed: { code: 'unmerged', count: 2 } },
        {}
      )?.reasons
    ).toEqual([
      { code: 'uncommitted', count: 3 },
      { code: 'unmerged', count: 2 }
    ])
  })
})
