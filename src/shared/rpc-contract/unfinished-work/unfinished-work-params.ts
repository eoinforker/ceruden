import { z } from 'zod'
import { lazyZodSchema } from '../../schema/lazy-zod-schema'

export const UnfinishedDismiss = lazyZodSchema(() =>
  z.object({
    key: z.string().min(1).max(2_000),
    fingerprint: z.string().min(1).max(200)
  })
)
