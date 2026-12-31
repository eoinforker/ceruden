import { expect, it } from 'vitest'
import {
  formatBotAccessRequestDeepLink,
  formatBotDeepLink
} from '../../../src/shared/bot-deep-link'
import { redirectSystemPath } from '../../app/+native-intent'
import { parseBotLinkTarget, withLinkedItem } from './bot-link-target'

const ITEM_LINK = 'ceruden://bot/pilot?conversation=slack%3AT1%3AC1%3A1.0&botItem=737'

it('keeps the linked item on whichever computer opens it, the picked one too', () => {
  const target = parseBotLinkTarget(ITEM_LINK)
  expect(target).toEqual({ kind: 'bot', botId: 'pilot', botItem: 737 })
  const picked = { computer: 'laptop' }
  expect(withLinkedItem(target!, picked)).toEqual({ computer: 'laptop', botItem: 737 })
  expect(withLinkedItem({ kind: 'bot', botId: 'pilot' }, picked)).toBe(picked)
})

it('keeps the links usePairingLinks opens out of the route table, so none of them opens twice', () => {
  const thread = formatBotDeepLink({
    botId: 'pilot',
    conversation: { source: 'slack', externalId: 'T1:C1:1.0:U1' }
  })
  const access = formatBotAccessRequestDeepLink({ token: 'a'.repeat(43) })
  for (const link of [thread, 'ceruden://bot/pilot', ITEM_LINK, access]) {
    expect(redirectSystemPath({ path: link })).toBeNull()
  }
  expect(redirectSystemPath({ path: 'ceruden://slack/link?t=fixture-token' })).toBeNull()
  expect(redirectSystemPath({ path: '/settings' })).toBe('/settings')
  expect(redirectSystemPath({ path: 'ceruden://pair?code=abc' })).toBeNull()
  // The page that says a code is missing still opens.
  expect(redirectSystemPath({ path: 'ceruden://pair' })).toBe('ceruden://pair')
})
