import { z } from 'zod'
import { lazyZodSchema } from '../../schema/lazy-zod-schema'

export const OnboardingSetupFreeStarterParams = lazyZodSchema(() =>
  z.strictObject({
    /** Optional starter model override; defaults to Ceruden's free no-account OpenCode Zen model. */
    model: z.string().trim().min(1).max(160).optional()
  })
)
