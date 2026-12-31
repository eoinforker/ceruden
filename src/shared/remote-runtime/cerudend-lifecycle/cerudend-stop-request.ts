/** Stop files reach only the watching cerudend; signals from stale PID records could stop an unrelated reused process. */
import { z } from 'zod'
import { lazyZodSchema } from '../../schema/lazy-zod-schema'
import { openEnum } from '../../validation/zod-salvage'

/** Plain request in the slot directory: the same graceful stop as SIGTERM. */
export const CERUDEND_STOP_REQUEST_FILENAME = '.cerudend-stop-request'
/** Prefix of an instance-bound request in the data root; older listeners never match it. */
export const CERUDEND_MANAGED_STOP_REQUEST_PREFIX = '.cerudend-managed-stop-request'
export const CERUDEND_MANAGED_STOP_REQUEST_MAX_BYTES = 32 * 1024
export const CERUDEND_STOP_RECEIPTS_DIRNAME = 'cerudend-stop-receipts'
export const CERUDEND_COMPLETE_MANAGED_STOP_FLAG = '--complete-managed-stop'
/** Names a staged request file instead of inline JSON; Windows hosts never put the JSON on argv. */
export const CERUDEND_MANAGED_STOP_REQUEST_FILE_FLAG = '--request-file'

/** One cerudend process: its PID, start time, and the instance lock record it published. */
export const CerudendManagedStopInstanceSchema = lazyZodSchema(() =>
  z.object({
    pid: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
    startedAtMs: z.number().finite().nonnegative().nullable(),
    /** Linux only, copied from the lock; older clients omit it and older slots drop it. */
    linuxStartTicks: z.string().regex(/^\d+$/).max(32).optional().catch(undefined),
    bootId: z.string().min(1).max(255).optional().catch(undefined),
    nonce: z.string().min(1).max(255),
    lockPath: z.string().min(1).max(4096)
  })
)

// A distinct version prevents an older reader from dropping the fence when it recovers a request.
export const CerudendManagedStopRequestSchema = lazyZodSchema(() =>
  z
    .object({
      schemaVersion: z.union([z.literal(1), z.literal(2)]),
      transactionId: z.uuid(),
      version: z.string().min(1).max(255),
      runtimeId: z.string().min(1).max(255),
      instance: CerudendManagedStopInstanceSchema,
      /** Host-clock expiry of the census admission fence owned by this transaction. */
      admissionDeadline: z.number().int().positive().max(Number.MAX_SAFE_INTEGER).optional(),
      /** Best effort: also retire the terminal daemon if it is provably idle. Never blocks the stop. */
      retireIdleDaemon: z.literal(true).optional()
    })
    .refine(
      (request) => (request.schemaVersion === 2) === (request.admissionDeadline !== undefined)
    )
)

export type CerudendManagedStopInstance = z.infer<typeof CerudendManagedStopInstanceSchema>
export type CerudendManagedStopRequest = z.infer<typeof CerudendManagedStopRequestSchema>

/** Equality key for a request; omits the incarnation, which an older client recovering it drops. */
export function cerudendManagedStopRequestKey(request: CerudendManagedStopRequest): string {
  const { instance, ...rest } = CerudendManagedStopRequestSchema.parse(request)
  const { linuxStartTicks: _ticks, bootId: _bootId, ...bound } = instance
  return JSON.stringify({ ...rest, instance: bound })
}
/** What a stopping cerudend must match before a managed request may stop it. */
export type CerudendManagedStopContext = Omit<
  CerudendManagedStopRequest,
  'schemaVersion' | 'transactionId' | 'admissionDeadline'
>

const STOP_VERDICTS = ['live', 'unverifiable', 'exited'] as const
const RETIREMENT_VERDICTS = ['retired', 'live', 'unverifiable'] as const

/** The execution host's verdict; `exited` only on proof, never on silence. */
export const CerudendManagedStopVerdictSchema = lazyZodSchema(() => z.enum(STOP_VERDICTS))

/** `retired` only when the daemon accepted; a busy daemon stays up and keeps its terminals. */
export const CerudendDaemonRetirementVerdictSchema = lazyZodSchema(() =>
  z.enum(RETIREMENT_VERDICTS)
)

// Read by clients older than the slot that printed them: unknown fields and arms degrade.
export const CerudendManagedStopCompletionSchema = lazyZodSchema(() =>
  z.object({
    ...CerudendManagedStopRequestSchema.shape,
    kind: z.literal('cerudend_managed_stop_completion'),
    verdict: openEnum(STOP_VERDICTS, 'unverifiable'),
    receiptPersisted: z.boolean(),
    /** For a request that asked to retire the daemon, the outcome its receipt recorded. */
    retirement: openEnum(RETIREMENT_VERDICTS, 'unverifiable').optional()
  })
)

/** What the stopping cerudend observed about its daemon, written before it exits. */
export const CerudendDaemonRetirementRecordSchema = lazyZodSchema(() =>
  z.strictObject({
    schemaVersion: z.literal(1),
    kind: z.literal('cerudend_managed_stop_retirement'),
    request: CerudendManagedStopRequestSchema,
    retirement: CerudendDaemonRetirementVerdictSchema,
    liveSessions: z.number().int().nonnegative().nullable(),
    reason: z.string().max(4096).nullable()
  })
)

export const CerudendCompletedStopReceiptSchema = lazyZodSchema(() =>
  z.strictObject({
    schemaVersion: z.literal(1),
    kind: z.literal('cerudend_managed_stop_completed'),
    request: CerudendManagedStopRequestSchema,
    exitedAt: z.iso.datetime({ offset: true }),
    /** Present only when the request asked to retire the daemon. */
    retirement: CerudendDaemonRetirementVerdictSchema.optional()
  })
)

export type CerudendManagedStopVerdict = z.infer<typeof CerudendManagedStopVerdictSchema>
export type CerudendManagedStopCompletion = z.infer<typeof CerudendManagedStopCompletionSchema>
export type CerudendCompletedStopReceipt = z.infer<typeof CerudendCompletedStopReceiptSchema>
export type CerudendDaemonRetirementVerdict = z.infer<typeof CerudendDaemonRetirementVerdictSchema>
export type CerudendDaemonRetirementRecord = z.infer<typeof CerudendDaemonRetirementRecordSchema>

export const CERUDEND_CANCEL_MANAGED_STOP_FLAG = '--cancel-managed-stop'
/** Readiness `health.stopRequests`: this build consumes stop files and both commands above. */
export const CERUDEND_STOP_REQUESTS_CAPABILITY = 1

/** Exclusive per-transaction creation ensures only cerudend dispatch or client cancellation can win. */
export const CerudendManagedStopDecisionSchema = lazyZodSchema(() =>
  z.strictObject({
    schemaVersion: z.literal(1),
    kind: z.literal('cerudend_managed_stop_decision'),
    request: CerudendManagedStopRequestSchema,
    decision: z.enum(['dispatched', 'canceled'])
  })
)

/** `dispatched` means cerudend already acted on the request; the caller must await its exit. */
export const CerudendManagedStopCancellationSchema = lazyZodSchema(() =>
  z.object({
    ...CerudendManagedStopRequestSchema.shape,
    kind: z.literal('cerudend_managed_stop_cancellation'),
    // Unknown degrades to `dispatched`: the caller then awaits exit rather than assume a cancel.
    outcome: openEnum(['canceled', 'dispatched'], 'dispatched')
  })
)

export type CerudendManagedStopDecision = z.infer<typeof CerudendManagedStopDecisionSchema>
export type CerudendManagedStopCancellation = z.infer<typeof CerudendManagedStopCancellationSchema>
