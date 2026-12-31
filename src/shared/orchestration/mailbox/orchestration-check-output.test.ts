import { describe, expect, it } from 'vitest'
import {
  formatOrchestrationCheckText,
  type OrchestrationMessageSummary
} from './orchestration-check-output'

describe('formatOrchestrationCheckText reply guidance', () => {
  const cerudenItemMail: OrchestrationMessageSummary = {
    id: 'msg_item_reply_fixture',
    delivery_contract: 'current_delivery',
    type: 'status',
    from_handle: 'ceruden:items',
    to_handle: 'ceruden_session_id:11111111-1111-4111-8111-111111111111',
    subject: 'Item changed',
    body: 'An item changed.'
  }
  const botItemMail = {
    ...cerudenItemMail,
    from_handle: 'ceruden_session_id:22222222-2222-4222-8222-222222222222'
  }
  const backgroundWakeMail = {
    ...cerudenItemMail,
    from_handle: 'ceruden:background-tasks'
  }
  const backgroundWakeHelperMail = {
    ...cerudenItemMail,
    from_handle: 'ceruden-bg-wake'
  }
  const replyAction = /^\[Reply:\s+\S+\s+orchestration reply --id msg_item_reply_fixture\b/m
  const check = (message: OrchestrationMessageSummary) =>
    formatOrchestrationCheckText({ messages: [message], count: 1 }, message.to_handle ?? '')

  it('omits the raw check reply action for Ceruden system senders only', () => {
    expect(check(botItemMail)).toMatch(replyAction)
    expect(check(cerudenItemMail)).not.toMatch(replyAction)
    expect(check(backgroundWakeMail)).not.toMatch(replyAction)
    expect(check(backgroundWakeHelperMail)).not.toMatch(replyAction)
  })
})
