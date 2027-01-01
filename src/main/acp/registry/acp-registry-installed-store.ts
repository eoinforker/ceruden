import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { z } from 'zod'
import {
  mapRegistryIdToCerudenAgent,
  type AcpRegistryInstalledRecord
} from '../../../shared/acp/acp-registry-types'
import { lazyZodSchema } from '../../../shared/schema/lazy-zod-schema'

const installedRecordSchema = lazyZodSchema(() =>
  z.object({
    id: z.string().regex(/^[a-z][a-z0-9-]*$/),
    name: z.string().min(1),
    version: z.string().min(1),
    description: z.string(),
    distributionKind: z.enum(['npx', 'uvx', 'binary']),
    command: z.string().min(1),
    args: z.array(z.string()),
    env: z.record(z.string(), z.string()),
    displayCommand: z.string().min(1),
    binaryPath: z.string().optional(),
    cerudenAgentId: z.string().optional(),
    cerudenCommandOverride: z.string().optional(),
    repository: z.string().optional(),
    website: z.string().optional(),
    icon: z.string().optional(),
    installedAt: z.number()
  })
)

const installedFileSchema = lazyZodSchema(() =>
  z.object({
    version: z.literal(1),
    agents: z.array(z.unknown())
  })
)

function installedManifestPath(userDataPath: string): string {
  return join(userDataPath, 'acp-registry', 'installed-agents.json')
}

export function acpRegistryBinaryInstallRoot(userDataPath: string, agentId: string): string {
  return join(userDataPath, 'acp-registry', 'bin', agentId)
}

export async function readInstalledAcpRegistryAgents(
  userDataPath: string
): Promise<AcpRegistryInstalledRecord[]> {
  try {
    const text = await readFile(installedManifestPath(userDataPath), 'utf8')
    const parsed = installedFileSchema.safeParse(JSON.parse(text))
    if (!parsed.success) {
      return []
    }
    const records: AcpRegistryInstalledRecord[] = []
    for (const item of parsed.data.agents) {
      const checked = installedRecordSchema.safeParse(item)
      if (!checked.success) {
        continue
      }
      const data = checked.data
      const mapped = mapRegistryIdToCerudenAgent(data.id)
      records.push({
        id: data.id,
        name: data.name,
        version: data.version,
        description: data.description,
        distributionKind: data.distributionKind,
        command: data.command,
        args: data.args,
        env: data.env,
        displayCommand: data.displayCommand,
        ...(data.binaryPath ? { binaryPath: data.binaryPath } : {}),
        ...(mapped ? { cerudenAgentId: mapped } : {}),
        ...(data.cerudenCommandOverride
          ? { cerudenCommandOverride: data.cerudenCommandOverride }
          : {}),
        ...(data.repository ? { repository: data.repository } : {}),
        ...(data.website ? { website: data.website } : {}),
        ...(data.icon ? { icon: data.icon } : {}),
        installedAt: data.installedAt
      })
    }
    return records
  } catch {
    return []
  }
}

export async function writeInstalledAcpRegistryAgents(
  userDataPath: string,
  records: readonly AcpRegistryInstalledRecord[]
): Promise<void> {
  const filePath = installedManifestPath(userDataPath)
  await mkdir(dirname(filePath), { recursive: true })
  const tmpPath = `${filePath}.${process.pid}.${Date.now()}.tmp`
  try {
    await writeFile(tmpPath, JSON.stringify({ version: 1, agents: records }, null, 2), 'utf8')
    await rename(tmpPath, filePath)
  } catch (error) {
    await rm(tmpPath, { force: true }).catch(() => undefined)
    throw error
  }
}
