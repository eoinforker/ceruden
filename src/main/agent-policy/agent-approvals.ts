// Agent actions waiting for the owner, and the one-time passes an approval grants.
import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import * as z from 'zod'
import { ACTION_CLASSES, type ActionRequest } from '../../shared/agent-policy/agent-action-policy'
import { lazyZodSchema } from '../../shared/schema/lazy-zod-schema'
import { writeAtomicStateFile } from '../telegram/telegram-state-file'
import { agentPolicyDir } from './agent-policy-store'

const PendingApprovalSchema = lazyZodSchema(() =>
  z.object({
    id: z.string(),
    fingerprint: z.string(),
    agentId: z.string(),
    integration: z.string(),
    action: z.string(),
    actionClass: z.enum(ACTION_CLASSES),
    agentName: z.string().nullable(),
    integrationName: z.string().nullable(),
    /** What the agent wants to send, cut to a readable length. */
    argsPreview: z.string(),
    createdAt: z.string()
  })
)

export type PendingApproval = z.infer<typeof PendingApprovalSchema>

export const ONCE_APPROVAL_TTL_MS = 10 * 60_000
const MAX_PENDING = 500
const ARGS_PREVIEW_CHARS = 4_000

export function previewArgs(args: unknown): string {
  const text = JSON.stringify(args ?? {}, null, 2)
  return text.length > ARGS_PREVIEW_CHARS ? `${text.slice(0, ARGS_PREVIEW_CHARS)}\n…` : text
}

export class AgentApprovals {
  private pending: PendingApproval[] | null = null
  private readonly passes = new Map<string, number>()
  private writes: Promise<unknown> = Promise.resolve()
  private readonly listeners = new Set<(pending: readonly PendingApproval[]) => void>()

  constructor(
    private readonly dir: () => string = agentPolicyDir,
    private readonly now: () => number = Date.now
  ) {}

  private get file(): string {
    return join(this.dir(), 'pending.json')
  }

  async list(): Promise<readonly PendingApproval[]> {
    if (this.pending) {
      return this.pending
    }
    try {
      const parsed: unknown = JSON.parse(await readFile(this.file, 'utf8'))
      this.pending = (Array.isArray(parsed) ? parsed : []).flatMap((item) => {
        const read = PendingApprovalSchema.safeParse(item)
        return read.success ? [read.data] : []
      })
    } catch {
      this.pending = []
    }
    return this.pending
  }

  private save(next: PendingApproval[]): Promise<void> {
    this.pending = next
    for (const listener of this.listeners) {
      listener(next)
    }
    const run = this.writes.then(() =>
      writeAtomicStateFile(this.file, `${JSON.stringify(next, null, 2)}\n`)
    )
    this.writes = run.catch(() => undefined)
    return run
  }

  /** One held request per exact call: asking again for the same call reuses it. */
  async hold(
    request: ActionRequest,
    fingerprint: string,
    shown: Pick<PendingApproval, 'agentName' | 'integrationName' | 'argsPreview'>
  ): Promise<PendingApproval> {
    const current = await this.list()
    const existing = current.find((item) => item.fingerprint === fingerprint)
    if (existing) {
      return existing
    }
    const item: PendingApproval = {
      ...request,
      id: randomUUID(),
      fingerprint,
      ...shown,
      createdAt: new Date(this.now()).toISOString()
    }
    await this.save([...current, item].slice(-MAX_PENDING))
    return item
  }

  /** Spends a one-time pass for exactly this call, if the owner granted one in the last 10 minutes. */
  takePass(fingerprint: string): boolean {
    const until = this.passes.get(fingerprint)
    this.passes.delete(fingerprint)
    return until !== undefined && until >= this.now()
  }

  async resolve(id: string, approve: boolean): Promise<PendingApproval | null> {
    const current = await this.list()
    const item = current.find((entry) => entry.id === id) ?? null
    if (!item) {
      return null
    }
    if (approve) {
      this.passes.set(item.fingerprint, this.now() + ONCE_APPROVAL_TTL_MS)
    }
    await this.save(current.filter((entry) => entry.id !== id))
    return item
  }

  onChange(listener: (pending: readonly PendingApproval[]) => void): () => void {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }
}
