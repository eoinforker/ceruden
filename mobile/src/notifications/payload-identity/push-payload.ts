// APNs nests custom fields under ceruden; FCM data is flat/string-valued. Read both and coerce numeric fields.
export type CerudenPushPayload = {
  readonly kind?: 'alert' | 'dismiss'
  readonly hostFingerprint: string
  readonly notificationId?: string
  readonly notificationSeq?: number
  readonly notificationEpoch?: string
  readonly paneKey?: string
  readonly worktreeId?: string
  readonly executionHost?: string
  readonly source?: string
  readonly agentState?: string
}

function readString(value: unknown): string | undefined {
  return typeof value === 'string' && value.length > 0 ? value : undefined
}

function readSeq(value: unknown): number | undefined {
  const raw = typeof value === 'number' ? value : Number(readString(value))
  return Number.isFinite(raw) ? raw : undefined
}

export function readCerudenPushPayload(data: unknown): CerudenPushPayload | null {
  if (!data || typeof data !== 'object') {
    return null
  }
  const outer: Record<string, unknown> = { ...data }
  const nested = outer.ceruden
  const record: Record<string, unknown> =
    nested && typeof nested === 'object' ? { ...nested } : outer
  // Push and socket alerts use the same paired-host identity.
  const hostFingerprint = readString(record.hostFingerprint)
  if (!hostFingerprint) {
    return null
  }
  return {
    hostFingerprint,
    ...(record.kind === 'dismiss' || record.kind === 'alert' ? { kind: record.kind } : {}),
    notificationId: readString(record.notificationId),
    notificationSeq: readSeq(record.notificationSeq),
    notificationEpoch: readString(record.notificationEpoch),
    paneKey: readString(record.paneKey),
    worktreeId: readString(record.worktreeId),
    executionHost: readString(record.executionHost),
    source: readString(record.source),
    agentState: readString(record.agentState)
  }
}
