import { describe, expect, it } from 'vitest'
import { BOT_AGENTS, BotSchema } from '../../shared/bot-types'
import { botWorkStyle } from '../../shared/bots/bot-work-style'
import { applyBotUpdates } from '../../shared/rpc-contract/bots-params'
import { makeTestBot } from './bot.test-fixture'
import { botRulesBlock } from './bot-preamble'

const DELEGATES = /worker-start|dispatch:|You are a coordinator|skills get orchestration/
const TRACKS = /item add|item set|needs-you|use Items/

describe('bot work style', () => {
  it('reads a record without the settings, or with a malformed one, as on, and keeps an off through a save', () => {
    const { useHelpers: _helpers, trackItems: _items, ...older } = makeTestBot({ id: 'b1' })
    expect(botWorkStyle(BotSchema.parse(older))).toEqual({ useHelpers: true, trackItems: true })
    expect(botWorkStyle(BotSchema.parse({ ...older, useHelpers: 'no' })).useHelpers).toBe(true)

    const off = applyBotUpdates(BotSchema.parse(older), { useHelpers: false, trackItems: false })
    const saved = BotSchema.parse(JSON.parse(JSON.stringify(off)))
    expect(botWorkStyle(saved)).toEqual({ useHelpers: false, trackItems: false })
    expect(botWorkStyle(applyBotUpdates(saved, { trackItems: true }))).toEqual({
      useHelpers: false,
      trackItems: true
    })
  })

  it('leaves out of the prompt what the owner turned off, for every agent', () => {
    for (const agent of BOT_AGENTS) {
      const block = (useHelpers: boolean, trackItems: boolean) =>
        botRulesBlock(agent, { useHelpers, trackItems })
      expect(block(true, true)).toBe(botRulesBlock(agent))
      expect(block(true, true)).toMatch(DELEGATES)
      expect(block(true, true)).toMatch(TRACKS)
      expect(block(false, true)).not.toMatch(DELEGATES)
      expect(block(false, true)).toMatch(TRACKS)
      expect(block(true, false)).toMatch(DELEGATES)
      expect(block(true, false)).not.toMatch(TRACKS)
      expect(block(false, false)).not.toMatch(DELEGATES)
      expect(block(false, false)).not.toMatch(TRACKS)
      expect(block(false, false)).toContain('Who can ask')
    }
  })
})
