import { randomUUID } from 'node:crypto'
import { mkdir, open, readFile, rename, rm } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { z } from 'zod'
import { lazyZodSchema } from '../../../../shared/schema/lazy-zod-schema'
import {
  isResumableTuiAgent,
  type AgentProviderSessionMetadata
} from '../../../../shared/agent-session/lifecycle/agent-session-resume'
import { getAgentResumeArgv } from '../../../../shared/agent-launch/startup/agent-resume-argv'

export const AGENT_RESTART_MANIFEST_FILENAME = 'agent-restart-manifest.json'
export const AGENT_RESTART_MANIFEST_VERSION = 1

export type AgentRestartManifestEntry = {
  paneKey: string
  worktreeId: string
  workspacePath: string
  cwd: string
  agentType: string
  conversationId: string | null
  providerSessionKey?: AgentProviderSessionMetadata['key']
  launchArgs?: readonly string[]
  envAllowlist?: readonly string[]
  resumeArgv: readonly string[] | null
  title?: string
  cleanlyStopped: boolean
  updatedAt: number
}

export type AgentRestartManifest = {
  version: 1
  bootId: string | null
  updatedAt: number
  entries: Record<string, AgentRestartManifestEntry>
}

export type InterruptedAgentsRecoverySnapshot = {
  acrossReboot: boolean
  previousBootId: string | null
  currentBootId: string | null
  entries: AgentRestartManifestEntry[]
}

const AgentRestartManifestEntrySchema = lazyZodSchema(() =>
  z.object({
    paneKey: z.string().min(1),
    worktreeId: z.string().min(1),
    workspacePath: z.string().min(1),
    cwd: z.string().min(1),
    agentType: z.string().min(1),
    conversationId: z.string().min(1).nullable(),
    providerSessionKey: z.enum(['session_id', 'conversation_id']).optional(),
    launchArgs: z.array(z.string()).optional(),
    envAllowlist: z.array(z.string()).optional(),
    resumeArgv: z.array(z.string().min(1)).nullable(),
    title: z.string().optional(),
    cleanlyStopped: z.boolean(),
    updatedAt: z.number().finite()
  })
)

const AgentRestartManifestSchema = lazyZodSchema(() =>
  z.object({
    version: z.literal(AGENT_RESTART_MANIFEST_VERSION),
    bootId: z.string().min(1).nullable(),
    updatedAt: z.number().finite(),
    entries: z.record(z.string(), AgentRestartManifestEntrySchema)
  })
)

/** Resolve the CLI resume argv for an agent pane, or null when no automatic resume flag exists. */
export function resolveAgentRestartResumeArgv(input: {
  agentType: string
  conversationId: string | null
  providerSessionKey?: AgentProviderSessionMetadata['key']
  effort?: string
}): string[] | null {
  if (!input.conversationId || !isResumableTuiAgent(input.agentType)) {
    return null
  }
  const key: AgentProviderSessionMetadata['key'] =
    input.providerSessionKey ??
    (input.agentType === 'cursor' || input.agentType === 'antigravity'
      ? 'conversation_id'
      : 'session_id')
  return getAgentResumeArgv(input.agentType, {
    key,
    id: input.conversationId,
    ...(input.effort ? { effort: input.effort } : {})
  })
}

async function writeJsonAtomically(filePath: string, payload: AgentRestartManifest): Promise<void> {
  const dir = dirname(filePath)
  await mkdir(dir, { recursive: true })
  const tmpPath = join(dir, `.agent-restart-manifest.${process.pid}.${randomUUID()}.tmp`)
  const serialized = `${JSON.stringify(payload, null, 2)}\n`
  let handle: Awaited<ReturnType<typeof open>> | null = null
  try {
    handle = await open(tmpPath, 'w', 0o600)
    await handle.writeFile(serialized, 'utf8')
    await handle.sync().catch(() => undefined)
    await handle.close()
    handle = null
    await rename(tmpPath, filePath)
  } catch (error) {
    if (handle) {
      await handle.close().catch(() => undefined)
    }
    await rm(tmpPath, { force: true }).catch(() => undefined)
    throw error
  }
}

export class AgentRestartManifestStore {
  readonly filePath: string
  private readonly now: () => number
  private manifest: AgentRestartManifest | null = null
  private writeChain: Promise<void> = Promise.resolve()

  constructor(options: { userDataPath: string; bootId: string | null; now?: () => number }) {
    this.filePath = join(options.userDataPath, AGENT_RESTART_MANIFEST_FILENAME)
    this.now = options.now ?? Date.now
    this.bootId = options.bootId
  }

  private readonly bootId: string | null

  async readRaw(): Promise<AgentRestartManifest | null> {
    try {
      const text = await readFile(this.filePath, 'utf8')
      const parsed = AgentRestartManifestSchema.safeParse(JSON.parse(text))
      return parsed.success ? parsed.data : null
    } catch {
      return null
    }
  }

  /** Reads entries that were not cleanly stopped prior to the current daemon boot. */
  async readInterruptedEntriesForRecovery(): Promise<InterruptedAgentsRecoverySnapshot> {
    const previous = await this.readRaw()
    const previousBootId = previous?.bootId ?? null
    const acrossReboot =
      previousBootId !== null && this.bootId !== null && previousBootId !== this.bootId
    const entries = Object.values(previous?.entries ?? {}).filter((entry) => !entry.cleanlyStopped)
    return {
      acrossReboot,
      previousBootId,
      currentBootId: this.bootId,
      entries
    }
  }

  private async ensureLoaded(): Promise<AgentRestartManifest> {
    if (this.manifest) {
      return this.manifest
    }
    const existing = await this.readRaw()
    this.manifest = {
      version: AGENT_RESTART_MANIFEST_VERSION,
      bootId: this.bootId,
      updatedAt: this.now(),
      entries: existing ? { ...existing.entries } : {}
    }
    return this.manifest
  }

  private enqueue(mutate: (manifest: AgentRestartManifest) => void): Promise<void> {
    const next = this.writeChain
      .catch(() => undefined)
      .then(async () => {
        const manifest = await this.ensureLoaded()
        mutate(manifest)
        manifest.bootId = this.bootId
        manifest.updatedAt = this.now()
        await writeJsonAtomically(this.filePath, manifest)
      })
    this.writeChain = next
    return next
  }

  /** Atomically records or updates a live agent pane so a hard power-off leaves a valid manifest. */
  recordLiveAgent(
    input: Omit<AgentRestartManifestEntry, 'cleanlyStopped' | 'updatedAt' | 'resumeArgv'> & {
      resumeArgv?: readonly string[] | null
    }
  ): Promise<void> {
    const resumeArgv =
      input.resumeArgv !== undefined
        ? input.resumeArgv
        : resolveAgentRestartResumeArgv({
            agentType: input.agentType,
            conversationId: input.conversationId,
            providerSessionKey: input.providerSessionKey
          })
    return this.enqueue((manifest) => {
      manifest.entries[input.paneKey] = {
        ...input,
        resumeArgv,
        cleanlyStopped: false,
        updatedAt: this.now()
      }
    })
  }

  markCleanlyStopped(paneKey: string): Promise<void> {
    return this.enqueue((manifest) => {
      const existing = manifest.entries[paneKey]
      if (!existing) {
        return
      }
      manifest.entries[paneKey] = {
        ...existing,
        cleanlyStopped: true,
        updatedAt: this.now()
      }
    })
  }

  markAllCleanlyStopped(): Promise<void> {
    return this.enqueue((manifest) => {
      const timestamp = this.now()
      for (const [paneKey, entry] of Object.entries(manifest.entries)) {
        if (!entry.cleanlyStopped) {
          manifest.entries[paneKey] = {
            ...entry,
            cleanlyStopped: true,
            updatedAt: timestamp
          }
        }
      }
    })
  }

  flush(): Promise<void> {
    return this.writeChain.catch(() => undefined)
  }
}
