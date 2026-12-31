// Who is on a Ceruden Cloud team, and changes to the plan that pays for it.
import { z } from 'zod'
import {
  CERUDEN_CLOUD_PLANS,
  type CerudenCloudChangeResult,
  type CerudenCloudTeam
} from '../../shared/cloud-computer/cloud-computer'
import { lazyZodSchema } from '../../shared/schema/lazy-zod-schema'
import { cerudenCloudClient } from './cloud-computer-driver'
import { readProviderKey } from './provider-key-store'

/** Null unless this account pays for a team. */
export async function readCloudTeam(): Promise<CerudenCloudTeam | null> {
  const key = await readProviderKey('ceruden-cloud').catch(() => null)
  const team = key ? cerudenCloudClient(key)?.team() : null
  return (await team?.catch(() => null)) ?? null
}

const AccountChangeSchema = lazyZodSchema(() =>
  z.discriminatedUnion('kind', [
    z.object({
      kind: z.literal('plan'),
      plan: z.enum(CERUDEN_CLOUD_PLANS),
      seats: z.number().int().positive()
    }),
    z.object({ kind: z.literal('addPerson'), handle: z.string().min(1).max(60) }),
    z.object({ kind: z.literal('removePerson'), githubId: z.string().regex(/^\d{1,20}$/) }),
    z.object({ kind: z.literal('leaveTeam') })
  ])
)

export async function changeCloudAccount(value: unknown): Promise<CerudenCloudChangeResult> {
  try {
    const change = AccountChangeSchema.parse(value)
    const key = await readProviderKey('ceruden-cloud')
    const client = key ? cerudenCloudClient(key) : null
    if (!client) {
      return { ok: false, error: 'Sign in to Ceruden Cloud first.' }
    }
    await client.change(change)
    return { ok: true }
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) }
  }
}
