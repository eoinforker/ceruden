// One approval policy for every agent action that leaves the app: allow, ask the owner, or deny.
export const ACTION_CLASSES = ['read', 'write', 'destructive', 'send-external'] as const
export type ActionClass = (typeof ACTION_CLASSES)[number]

export const POLICY_EFFECTS = ['allow', 'ask', 'deny'] as const
export type PolicyEffect = (typeof POLICY_EFFECTS)[number]

export type PolicyRule = {
  id: string
  /** Absent: every agent. */
  agentId?: string
  /** Absent: every integration (an MCP server, a Composio app, a native app). */
  integration?: string
  actionClass?: ActionClass
  /** One tool or action name; wins over a class rule. */
  action?: string
  effect: PolicyEffect
  /** Milliseconds since the epoch; the rule stops counting then. Absent: until removed. */
  expiresAt?: number
  /** Names shown to the owner; never matched on. */
  agentName?: string
  integrationName?: string
}

export type PolicyDefaults = Record<ActionClass, PolicyEffect>

export const DEFAULT_POLICY: PolicyDefaults = {
  read: 'allow',
  write: 'ask',
  destructive: 'ask',
  'send-external': 'ask'
}

export type ActionRequest = {
  agentId: string
  integration: string
  action: string
  actionClass: ActionClass
}

export type PolicyDecision = { effect: PolicyEffect; ruleId: string | null }

const EFFECT_STRENGTH: Record<PolicyEffect, number> = { allow: 0, ask: 1, deny: 2 }

function matches(rule: PolicyRule, request: ActionRequest): boolean {
  if (rule.agentId !== undefined && rule.agentId !== request.agentId) {
    return false
  }
  if (rule.integration !== undefined && rule.integration !== request.integration) {
    return false
  }
  if (rule.action !== undefined && rule.action !== request.action) {
    return false
  }
  if (rule.actionClass !== undefined && rule.actionClass !== request.actionClass) {
    return false
  }
  return true
}

/** Higher is more specific: an action beats a class, an agent beats everyone, an integration beats any. */
function specificity(rule: PolicyRule): number {
  return (
    (rule.action !== undefined ? 8 : rule.actionClass !== undefined ? 4 : 0) +
    (rule.agentId !== undefined ? 2 : 0) +
    (rule.integration !== undefined ? 1 : 0)
  )
}

/** The most specific matching rule decides; at equal specificity the stricter effect wins. */
export function decideAction(
  rules: readonly PolicyRule[],
  defaults: PolicyDefaults,
  request: ActionRequest
): PolicyDecision {
  let best: PolicyRule | null = null
  for (const rule of rules) {
    if (!matches(rule, request)) {
      continue
    }
    if (
      best === null ||
      specificity(rule) > specificity(best) ||
      (specificity(rule) === specificity(best) &&
        EFFECT_STRENGTH[rule.effect] > EFFECT_STRENGTH[best.effect])
    ) {
      best = rule
    }
  }
  return best
    ? { effect: best.effect, ruleId: best.id }
    : { effect: defaults[request.actionClass] ?? 'ask', ruleId: null }
}

export type McpToolAnnotations = {
  readOnlyHint?: boolean
  destructiveHint?: boolean
  openWorldHint?: boolean
}

const READ_VERBS = /^(get|list|search|read|fetch|find|query|describe|view|show|lookup|count|check)$/
const WRITE_VERBS =
  /^(create|update|upsert|execute|exec|eval|add|write|insert|edit|modify|put|save|apply|assign|move|rename|upload|import|install|enable|disable|approve|submit|invoke|replace|resolve|toggle|grant|clear|reset|mutate)$/
// These are also common nouns ("get_commit"), so they only decide when they come first.
const LEADING_WRITE_VERBS =
  /^(run|set|start|stop|restart|cancel|open|close|merge|commit|push|patch|deploy|copy|trigger|call|sync|mark)$/
const DESTRUCTIVE_VERBS = /^(delete|remove|destroy|drop|purge|archive|erase|wipe|revoke|trash)$/
const SEND_VERBS = /^(send|post|email|mail|message|publish|invite|reply|share|tweet|notify|dm)$/

function nameWords(name: string): string[] {
  return name
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean)
}

/** Annotations win; else the tool name's verbs. A name that is not plainly a read counts as a write. */
export function classifyMcpTool(name: string, annotations?: McpToolAnnotations): ActionClass {
  if (annotations?.readOnlyHint === true) {
    return 'read'
  }
  if (annotations?.destructiveHint === true) {
    return 'destructive'
  }
  if (annotations?.openWorldHint === true) {
    return 'send-external'
  }
  const words = nameWords(name)
  if (words.some((word) => DESTRUCTIVE_VERBS.test(word))) {
    return 'destructive'
  }
  if (words.some((word) => SEND_VERBS.test(word))) {
    return 'send-external'
  }
  const isWrite = (word: string): boolean => WRITE_VERBS.test(word)
  const first = words.find(
    (word) => READ_VERBS.test(word) || isWrite(word) || LEADING_WRITE_VERBS.test(word)
  )
  if (first && READ_VERBS.test(first) && !words.some(isWrite)) {
    return 'read'
  }
  return 'write'
}

/** Stable JSON: object keys sorted at every depth, so equal arguments hash equally. */
export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value ?? null)
  }
  if (Array.isArray(value)) {
    return `[${value.map(canonicalJson).join(',')}]`
  }
  const entries = Object.keys(value as Record<string, unknown>)
    .sort()
    .map(
      (key) => `${JSON.stringify(key)}:${canonicalJson((value as Record<string, unknown>)[key])}`
    )
  return `{${entries.join(',')}}`
}
