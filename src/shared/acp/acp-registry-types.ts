import { z } from 'zod'
import type { TuiAgent } from '../agent-launch/catalog/tui-agent'
import { lazyZodSchema } from '../schema/lazy-zod-schema'

export const ACP_REGISTRY_CDN_BASE = 'https://cdn.agentclientprotocol.com/registry/v1/latest/'
export const ACP_REGISTRY_INDEX_URL = `${ACP_REGISTRY_CDN_BASE}registry.json`

export const ACP_REGISTRY_IPC_CHANNELS = [
  'acpRegistry:list',
  'acpRegistry:refresh',
  'acpRegistry:install',
  'acpRegistry:remove'
] as const

export type AcpRegistryIpcChannel = (typeof ACP_REGISTRY_IPC_CHANNELS)[number]
export type AcpRegistryDistributionKind = 'npx' | 'uvx' | 'binary'

export const ACP_REGISTRY_DISTRIBUTION_KINDS: readonly AcpRegistryDistributionKind[] = [
  'npx',
  'uvx',
  'binary'
]

export function isSafeHttpUrl(value: string): boolean {
  try {
    const parsed = new URL(value)
    return parsed.protocol === 'https:' || parsed.protocol === 'http:'
  } catch {
    return false
  }
}

export function isSafeHttpsUrl(value: string): boolean {
  try {
    const parsed = new URL(value)
    return parsed.protocol === 'https:'
  } catch {
    return false
  }
}

const envRecordSchema = lazyZodSchema(() => z.record(z.string(), z.string()))

export const acpRegistryBinaryTargetSchema = lazyZodSchema(() =>
  z.object({
    archive: z.string().refine(isSafeHttpsUrl, 'Archive must be an https URL'),
    cmd: z.string().min(1),
    args: z.array(z.string()).optional(),
    env: envRecordSchema.optional(),
    sha256: z
      .string()
      .regex(/^[a-fA-F0-9]{64}$/)
      .transform((sha) => sha.toLowerCase())
      .optional()
  })
)

export const acpRegistryPackageDistSchema = lazyZodSchema(() =>
  z.object({
    package: z.string().trim().min(1),
    args: z.array(z.string()).optional(),
    env: envRecordSchema.optional()
  })
)

export const acpRegistryDistributionSchema = lazyZodSchema(() =>
  z
    .object({
      npx: acpRegistryPackageDistSchema.optional(),
      uvx: acpRegistryPackageDistSchema.optional(),
      binary: z.record(z.string(), acpRegistryBinaryTargetSchema).optional()
    })
    .refine(
      (dist) =>
        Boolean(dist.npx) ||
        Boolean(dist.uvx) ||
        Boolean(dist.binary && Object.keys(dist.binary).length > 0),
      'At least one distribution (npx, uvx, or binary) is required'
    )
)

export const acpRegistryEntrySchema = lazyZodSchema(() =>
  z.object({
    id: z.string().regex(/^[a-z][a-z0-9-]*$/),
    name: z.string().trim().min(1),
    version: z.string().regex(/^\d[0-9A-Za-z.+-]*$/),
    description: z.string().trim().min(1),
    repository: z.string().nullable().optional(),
    website: z.string().nullable().optional(),
    authors: z.array(z.string().trim().min(1)).optional(),
    license: z.string().trim().min(1).optional(),
    icon: z.string().nullable().optional(),
    distribution: acpRegistryDistributionSchema
  })
)

export const acpRegistryDocumentEnvelopeSchema = lazyZodSchema(() =>
  z.object({
    version: z.string().min(1).optional(),
    agents: z.array(z.unknown())
  })
)

export const acpRegistryInstallRequestSchema = lazyZodSchema(() =>
  z.object({
    id: z.string().regex(/^[a-z][a-z0-9-]*$/),
    distributionKind: z.enum(['npx', 'uvx', 'binary']).optional(),
    preparePackage: z.boolean().optional()
  })
)

export const acpRegistryIdSchema = lazyZodSchema(() => z.string().regex(/^[a-z][a-z0-9-]*$/))

export type AcpRegistryBinaryTargetSpec = z.infer<typeof acpRegistryBinaryTargetSchema>
export type AcpRegistryPackageDistribution = z.infer<typeof acpRegistryPackageDistSchema>
export type AcpRegistryDistribution = z.infer<typeof acpRegistryDistributionSchema>

export type AcpRegistryEntry = {
  id: string
  name: string
  version: string
  description: string
  repository?: string
  website?: string
  authors?: string[]
  license?: string
  icon?: string
  distribution: AcpRegistryDistribution
}

export type AcpRegistryDocument = {
  version: string
  agents: AcpRegistryEntry[]
}

export type AcpRegistryLaunchSpec = {
  distributionKind: AcpRegistryDistributionKind
  command: string
  args: string[]
  env: Record<string, string>
  displayCommand: string
  packageSpec?: string
  archiveUrl?: string
  archiveSha256?: string
  binaryMember?: string
  supportedOnHost: boolean
  unsupportedReason?: string
}

export type AcpRegistryInstalledRecord = {
  id: string
  name: string
  version: string
  description: string
  distributionKind: AcpRegistryDistributionKind
  command: string
  args: string[]
  env: Record<string, string>
  displayCommand: string
  binaryPath?: string
  cerudenAgentId?: TuiAgent
  cerudenCommandOverride?: string
  repository?: string
  website?: string
  icon?: string
  installedAt: number
}

export type AcpRegistryCatalogItem = {
  entry: AcpRegistryEntry
  distributions: AcpRegistryDistributionKind[]
  recommendedLaunch: AcpRegistryLaunchSpec | null
  launchesByDistribution: Partial<Record<AcpRegistryDistributionKind, AcpRegistryLaunchSpec>>
  cerudenAgentId?: TuiAgent
  installed: boolean
  installedRecord?: AcpRegistryInstalledRecord
  detectedInCeruden: boolean
}

export type AcpRegistryCatalogSource = 'live' | 'cache' | 'fallback'

export type AcpRegistryCatalogSnapshot = {
  version: string
  source: AcpRegistryCatalogSource
  offline: boolean
  fetchedAt: number | null
  hostTarget: string | null
  error?: string
  items: AcpRegistryCatalogItem[]
}

export type AcpRegistrySearchFilter = {
  query?: string
  distribution?: AcpRegistryDistributionKind | 'all'
  installedOnly?: boolean
}

export type AcpRegistryInstallRequest = {
  id: string
  distributionKind?: AcpRegistryDistributionKind
  preparePackage?: boolean
}

export type AcpRegistryInstallResult = {
  ok: boolean
  record?: AcpRegistryInstalledRecord
  cerudenAgentId?: TuiAgent
  setupCommand?: string
  warnings?: string[]
  error?: string
}

export type AcpRegistryRemoveResult = {
  ok: boolean
  error?: string
}

const REGISTRY_ID_TO_CERUDEN_AGENT: Readonly<Record<string, TuiAgent>> = {
  'amp-acp': 'amp',
  'antigravity-acp': 'antigravity',
  auggie: 'aug',
  autohand: 'autohand',
  'claude-acp': 'claude',
  cline: 'cline',
  'codebuddy-code': 'codebuddy',
  'codex-acp': 'codex',
  cursor: 'cursor',
  devin: 'devin',
  'factory-droid': 'droid',
  gemini: 'gemini',
  'github-copilot-cli': 'copilot',
  goose: 'goose',
  'grok-build': 'grok',
  hermes: 'hermes',
  kilo: 'kilo',
  kimi: 'kimi',
  'kimi-code': 'kimi',
  kiro: 'kiro',
  'minimax-code': 'minimax-code',
  'mistral-vibe': 'mistral-vibe',
  'muse-code': 'muse',
  opencode: 'opencode',
  'opencode-v2': 'opencode2',
  'pi-acp': 'pi',
  'qwen-code': 'qwen-code'
}

export function mapRegistryIdToCerudenAgent(registryId: string): TuiAgent | undefined {
  return Object.hasOwn(REGISTRY_ID_TO_CERUDEN_AGENT, registryId)
    ? REGISTRY_ID_TO_CERUDEN_AGENT[registryId]
    : undefined
}
