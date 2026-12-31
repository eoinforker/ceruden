// The owner's approval rules and per-class defaults, one JSON file in ~/.ceruden/agent-policy.
import { readFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'
import {
  ACTION_CLASSES,
  DEFAULT_POLICY,
  POLICY_EFFECTS,
  type PolicyDefaults,
  type PolicyRule
} from '../../shared/agent-policy/agent-action-policy'
import { writeAtomicStateFile } from '../telegram/telegram-state-file'

export function agentPolicyDir(): string {
  return join(homedir(), '.ceruden', 'agent-policy')
}

/** Off until the owner turns it on: then every call is decided and recorded. */
export type AgentPolicy = { enabled: boolean; rules: PolicyRule[]; defaults: PolicyDefaults }

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const isEffect = (value: unknown): value is PolicyRule['effect'] =>
  POLICY_EFFECTS.some((effect) => effect === value)

const isClass = (value: unknown): value is NonNullable<PolicyRule['actionClass']> =>
  ACTION_CLASSES.some((actionClass) => actionClass === value)

const optionalString = (value: unknown): string | undefined =>
  typeof value === 'string' && value.length > 0 && value.length <= 512 ? value : undefined

/** Drops anything malformed rather than guessing, so a bad file never widens access. */
export function sanitizePolicy(raw: unknown): AgentPolicy {
  const record = isRecord(raw) ? raw : {}
  const defaults: PolicyDefaults = { ...DEFAULT_POLICY }
  const rawDefaults = record.defaults
  if (isRecord(rawDefaults)) {
    for (const actionClass of ACTION_CLASSES) {
      const effect = rawDefaults[actionClass]
      if (isEffect(effect)) {
        defaults[actionClass] = effect
      }
    }
  }
  const rules: PolicyRule[] = []
  for (const rule of Array.isArray(record.rules) ? record.rules : []) {
    if (!isRecord(rule)) {
      continue
    }
    const id = optionalString(rule.id)
    if (!id || !isEffect(rule.effect)) {
      continue
    }
    if (rule.actionClass !== undefined && !isClass(rule.actionClass)) {
      continue
    }
    // A scope or end that can't be read would make the rule reach further than the owner chose.
    const scopes = [rule.agentId, rule.integration, rule.action]
    if (scopes.some((value) => value !== undefined && !optionalString(value))) {
      continue
    }
    if (rule.expiresAt !== undefined && !Number.isFinite(rule.expiresAt)) {
      continue
    }
    rules.push({
      id,
      effect: rule.effect,
      ...(optionalString(rule.agentId) ? { agentId: optionalString(rule.agentId) } : {}),
      ...(optionalString(rule.integration)
        ? { integration: optionalString(rule.integration) }
        : {}),
      ...(isClass(rule.actionClass) ? { actionClass: rule.actionClass } : {}),
      ...(optionalString(rule.action) ? { action: optionalString(rule.action) } : {}),
      ...(typeof rule.expiresAt === 'number' ? { expiresAt: rule.expiresAt } : {}),
      ...(optionalString(rule.agentName) ? { agentName: optionalString(rule.agentName) } : {}),
      ...(optionalString(rule.integrationName)
        ? { integrationName: optionalString(rule.integrationName) }
        : {})
    })
  }
  return { enabled: record.enabled === true, rules: rules.slice(0, 5_000), defaults }
}

export const isExpired = (rule: PolicyRule, now: number): boolean =>
  rule.expiresAt !== undefined && rule.expiresAt <= now

export class AgentPolicyStore {
  private cached: AgentPolicy | null = null
  private writes: Promise<unknown> = Promise.resolve()
  private readonly listeners = new Set<(policy: AgentPolicy) => void>()

  constructor(private readonly dir: () => string = agentPolicyDir) {}

  private get file(): string {
    return join(this.dir(), 'policy.json')
  }

  async read(): Promise<AgentPolicy> {
    if (this.cached) {
      return this.cached
    }
    try {
      this.cached = sanitizePolicy(JSON.parse(await readFile(this.file, 'utf8')))
    } catch (error) {
      // Only a missing file means "never turned on": a damaged one must not switch protection off.
      const missing = error instanceof Error && 'code' in error && error.code === 'ENOENT'
      this.cached = sanitizePolicy({ enabled: !missing })
    }
    return this.cached
  }

  /** Serialized so two quick changes never write each other's stale copy. */
  write(next: AgentPolicy | ((current: AgentPolicy) => AgentPolicy)): Promise<AgentPolicy> {
    const run = this.writes.then(async () => {
      const policy = sanitizePolicy(typeof next === 'function' ? next(await this.read()) : next)
      await writeAtomicStateFile(this.file, `${JSON.stringify(policy, null, 2)}\n`)
      this.cached = policy
      for (const listener of this.listeners) {
        listener(policy)
      }
      return policy
    })
    this.writes = run.catch(() => undefined)
    return run
  }

  addRule(rule: PolicyRule): Promise<AgentPolicy> {
    return this.write((current) => ({
      ...current,
      rules: [...current.rules.filter((r) => r.id !== rule.id && !isExpired(r, Date.now())), rule]
    }))
  }

  onChange(listener: (policy: AgentPolicy) => void): () => void {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }
}
