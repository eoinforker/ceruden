// Append-only, hash-chained record of every policy decision; arguments are kept only as a digest.
import { appendFile, mkdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import * as z from 'zod'
import {
  ACTION_CLASSES,
  POLICY_EFFECTS,
  canonicalJson,
  type ActionClass,
  type PolicyEffect
} from '../../shared/agent-policy/agent-action-policy'
import { lazyZodSchema } from '../../shared/schema/lazy-zod-schema'
import { sha256Hex } from '../../shared/agent-policy/agent-policy-hash'
import { agentPolicyDir } from './agent-policy-store'

const AUDIT_OUTCOMES = ['forwarded', 'blocked', 'held-for-approval', 'approved', 'denied'] as const

// Loose: an added field must still count in the hash, or an edit that adds one would pass.
const AuditEntrySchema = lazyZodSchema(() =>
  z.looseObject({
    ts: z.string(),
    agentId: z.string(),
    integration: z.string(),
    action: z.string(),
    actionClass: z.enum(ACTION_CLASSES),
    decision: z.enum(POLICY_EFFECTS),
    outcome: z.enum(AUDIT_OUTCOMES),
    argsDigest: z.string(),
    prevHash: z.string(),
    hash: z.string()
  })
)

export type AuditEntry = {
  ts: string
  agentId: string
  integration: string
  action: string
  actionClass: ActionClass
  decision: PolicyEffect
  outcome: (typeof AUDIT_OUTCOMES)[number]
  argsDigest: string
  prevHash: string
  hash: string
}

export type AuditInput = Omit<AuditEntry, 'ts' | 'prevHash' | 'hash'>

const GENESIS = '0'.repeat(64)

export function hashAuditEntry(entry: Omit<AuditEntry, 'hash'>): string {
  return sha256Hex(`${entry.prevHash}\n${canonicalJson(entry)}`)
}

/** Index of the first entry whose hash or link does not hold; -1 when the whole chain checks out. */
export function firstBrokenAuditEntry(entries: readonly AuditEntry[]): number {
  let prev = GENESIS
  for (let i = 0; i < entries.length; i++) {
    const { hash, ...rest } = entries[i]!
    if (rest.prevHash !== prev || hashAuditEntry(rest) !== hash) {
      return i
    }
    prev = hash
  }
  return -1
}

/** Stands in for an unreadable line, so verify reports it as a broken link. */
const UNREADABLE: AuditEntry = {
  ts: '',
  agentId: '',
  integration: '',
  action: '',
  actionClass: 'write',
  decision: 'ask',
  outcome: 'blocked',
  argsDigest: '',
  prevHash: '',
  hash: ''
}

function parseLine(line: string): AuditEntry {
  try {
    const read = AuditEntrySchema.safeParse(JSON.parse(line))
    return read.success ? read.data : UNREADABLE
  } catch {
    return UNREADABLE
  }
}

const parseLines = (text: string): AuditEntry[] =>
  text
    .split('\n')
    .filter((line) => line.trim())
    .map(parseLine)

export class AgentAuditLog {
  private lastHash: string | null = null
  private appends: Promise<unknown> = Promise.resolve()

  constructor(
    private readonly dir: () => string = agentPolicyDir,
    private readonly now: () => Date = () => new Date()
  ) {}

  private get file(): string {
    return join(this.dir(), 'audit.jsonl')
  }

  private async readAll(): Promise<AuditEntry[]> {
    try {
      return parseLines(await readFile(this.file, 'utf8'))
    } catch {
      return []
    }
  }

  append(input: AuditInput): Promise<AuditEntry> {
    const run = this.appends.then(async () => {
      if (this.lastHash === null) {
        this.lastHash = (await this.readAll()).at(-1)?.hash || GENESIS
      }
      const unsigned = { ts: this.now().toISOString(), ...input, prevHash: this.lastHash }
      const entry: AuditEntry = { ...unsigned, hash: hashAuditEntry(unsigned) }
      await mkdir(this.dir(), { recursive: true, mode: 0o700 })
      await appendFile(this.file, `${JSON.stringify(entry)}\n`, { mode: 0o600 })
      this.lastHash = entry.hash
      return entry
    })
    this.appends = run.catch(() => undefined)
    return run
  }

  /** Newest first. */
  async page(offset: number, limit: number): Promise<{ entries: AuditEntry[]; total: number }> {
    const all = await this.readAll()
    const newestFirst = all.filter((entry) => entry !== UNREADABLE).toReversed()
    return { entries: newestFirst.slice(offset, offset + limit), total: all.length }
  }

  async verify(): Promise<{ ok: boolean; entries: number; brokenAt: number | null }> {
    const all = await this.readAll()
    const broken = firstBrokenAuditEntry(all)
    return { ok: broken === -1, entries: all.length, brokenAt: broken === -1 ? null : broken }
  }
}
