import { describe, expect, it } from 'vitest'
import {
  classifyMcpTool,
  decideAction,
  DEFAULT_POLICY,
  type ActionRequest,
  type PolicyRule
} from './agent-action-policy'
import { approvalFingerprint } from './agent-policy-hash'

const request: ActionRequest = {
  agentId: 'bot-a',
  integration: 'notion',
  action: 'pages_delete',
  actionClass: 'destructive'
}

describe('decideAction', () => {
  it('falls back to the class default with no matching rule', () => {
    expect(decideAction([], DEFAULT_POLICY, request)).toEqual({ effect: 'ask', ruleId: null })
    expect(decideAction([], DEFAULT_POLICY, { ...request, actionClass: 'read' }).effect).toBe(
      'allow'
    )
  })

  it('lets the most specific rule win and the stricter effect break ties', () => {
    const rules: PolicyRule[] = [
      { id: 'global-deny', actionClass: 'destructive', effect: 'deny' },
      { id: 'agent-allow', agentId: 'bot-a', actionClass: 'destructive', effect: 'allow' },
      { id: 'other-agent', agentId: 'bot-b', action: 'pages_delete', effect: 'allow' }
    ]
    expect(decideAction(rules, DEFAULT_POLICY, request).ruleId).toBe('agent-allow')

    const exact: PolicyRule = {
      id: 'exact-deny',
      agentId: 'bot-a',
      action: 'pages_delete',
      effect: 'deny'
    }
    expect(decideAction([...rules, exact], DEFAULT_POLICY, request)).toEqual({
      effect: 'deny',
      ruleId: 'exact-deny'
    })

    const tie: PolicyRule[] = [
      { id: 'tie-allow', integration: 'notion', effect: 'allow' },
      { id: 'tie-deny', integration: 'notion', effect: 'deny' }
    ]
    expect(decideAction(tie, DEFAULT_POLICY, request).effect).toBe('deny')
  })
})

describe('classifyMcpTool', () => {
  it('trusts annotations first, then verbs, and treats the unknown as a write', () => {
    expect(classifyMcpTool('delete_page', { readOnlyHint: true })).toBe('read')
    expect(classifyMcpTool('notes', { destructiveHint: true })).toBe('destructive')
    expect(classifyMcpTool('sendEmail')).toBe('send-external')
    expect(classifyMcpTool('list_issues')).toBe('read')
    expect(classifyMcpTool('github_get_issue')).toBe('read')
    expect(classifyMcpTool('get_commit')).toBe('read')
    expect(classifyMcpTool('run_query')).toBe('write')
    expect(classifyMcpTool('execute_sql_query')).toBe('write')
    expect(classifyMcpTool('create_list')).toBe('write')
    expect(classifyMcpTool('updateListItem')).toBe('write')
    expect(classifyMcpTool('drop_table')).toBe('destructive')
    expect(classifyMcpTool('create_issue')).toBe('write')
    expect(classifyMcpTool('frobnicate')).toBe('write')
  })
})

describe('approvalFingerprint', () => {
  it('ignores key order but not values', () => {
    const a = approvalFingerprint(request, { id: 1, tags: ['x'], opts: { b: 2, a: 1 } })
    const b = approvalFingerprint(request, { opts: { a: 1, b: 2 }, tags: ['x'], id: 1 })
    expect(a).toBe(b)
    expect(approvalFingerprint(request, { id: 2 })).not.toBe(
      approvalFingerprint(request, { id: 1 })
    )
  })
})
