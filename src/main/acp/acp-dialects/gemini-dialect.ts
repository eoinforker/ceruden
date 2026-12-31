import { z } from 'zod'
import { usageLimitResetsAt } from '../../../shared/agent-session/failures/agent-session-usage-limit'
import { lazyZodSchema } from '../../../shared/schema/lazy-zod-schema'
import { acpErrorDataWords, type AcpAgentError } from '../transport/acp-errors'
import type { AcpDialect, AcpTurnEnding } from './acp-dialect'
import { isProviderBillingRefusal } from './provider-billing-refusal'
import { providerResetWaitMs } from './provider-reset-wait'
import { providerUsageLimitEnding } from './provider-usage-limit-ending'

const GEMINI_QUOTA_SIGNAL =
  /\b(?:RESOURCE_EXHAUSTED|quota exceeded|exceeded your current quota|exhausted your (?:quota|capacity)|rate limit exceeded|too many requests)\b/i
const WEEKLY_LIMIT = /\bweekly\b/i

const geminiErrorDataSchema = lazyZodSchema(() =>
  z.looseObject({
    status: z.string().optional().catch(undefined),
    message: z.string().optional().catch(undefined),
    error: z
      .union([
        z.string(),
        z.looseObject({
          status: z.string().optional().catch(undefined),
          message: z.string().optional().catch(undefined)
        })
      ])
      .optional()
      .catch(undefined)
  })
)

function geminiErrorWords(error: AcpAgentError): string {
  const parsed = geminiErrorDataSchema.safeParse(error.data).data
  const nested = parsed?.error
  return [
    acpErrorDataWords(error.data),
    parsed?.status,
    parsed?.message,
    typeof nested === 'string' ? nested : undefined,
    typeof nested === 'object' ? nested.status : undefined,
    typeof nested === 'object' ? nested.message : undefined,
    error.message
  ]
    .filter((part): part is string => typeof part === 'string' && part.trim().length > 0)
    .join('\n')
}

function geminiPromptFailure(
  error: AcpAgentError,
  at: number
): Pick<AcpTurnEnding, 'stopReason' | 'usageLimit'> | undefined {
  const words = geminiErrorWords(error)
  if (error.code !== 429 && !GEMINI_QUOTA_SIGNAL.test(words)) {
    return undefined
  }
  if (isProviderBillingRefusal(words)) {
    return { stopReason: 'error' }
  }
  const wait = providerResetWaitMs(words)
  const resetsAt = wait === undefined ? undefined : usageLimitResetsAt(Math.ceil(at + wait), at)
  return providerUsageLimitEnding(WEEKLY_LIMIT.test(words), resetsAt)
}

// Failed prompts carry the model API's HTTP status as their error code.
export const GEMINI_ACP_DIALECT: AcpDialect = {
  authenticationRequired: (error) => error.code === 401,
  promptFailure: geminiPromptFailure,
  clientCapabilities: { elicitation: { form: {} } },
  compactCommand: '/compress',
  // Ceruden's /compact runs /compress; /clear (and /reset, /new) would empty the session under the transcript.
  withheldCommands: ['compress', 'clear', 'reset', 'new'],
  // Its ACP server reads a file only from a resource link and sends `@path` text on as typed.
  linksFileMentions: true
}
