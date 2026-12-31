import * as z from 'zod'
import { ACTION_CLASSES, POLICY_EFFECTS } from '../../agent-policy/agent-action-policy'
import { lazyZodSchema } from '../../schema/lazy-zod-schema'
import { requiredString } from '../rpc-param-primitives'

const Effect = lazyZodSchema(() => z.enum(POLICY_EFFECTS))
const ActionClassValue = lazyZodSchema(() => z.enum(ACTION_CLASSES))
const ShortString = lazyZodSchema(() => z.string().trim().min(1).max(512))

const Rule = lazyZodSchema(() =>
  z.object({
    id: ShortString,
    agentId: ShortString.optional(),
    integration: ShortString.optional(),
    actionClass: ActionClassValue.optional(),
    action: ShortString.optional(),
    effect: Effect,
    expiresAt: z.number().finite().optional(),
    agentName: ShortString.optional(),
    integrationName: ShortString.optional()
  })
)

export const AgentPolicySet = lazyZodSchema(() =>
  z.object({
    enabled: z.boolean(),
    rules: z.array(Rule).max(5_000),
    defaults: z.object({
      read: Effect,
      write: Effect,
      destructive: Effect,
      'send-external': Effect
    })
  })
)

export const AgentApprovalResolve = lazyZodSchema(() =>
  z.object({
    id: requiredString('Missing approval ID'),
    approve: z.boolean(),
    scope: z.enum(['once', 'hour', 'always']).optional()
  })
)

export const AgentAuditPage = lazyZodSchema(() =>
  z.object({
    offset: z.number().int().nonnegative().max(10_000_000).optional(),
    limit: z.number().int().positive().max(500).optional()
  })
)
