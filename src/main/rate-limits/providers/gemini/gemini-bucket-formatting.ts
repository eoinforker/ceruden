import type {
  RateLimitBucket,
  RateLimitWindow
} from '../../../../shared/agent-usage/rate-limits/rate-limit-types'
import { deriveMostConstrainedWindow } from '../../rate-limit-bucket-summary'

const MODEL_ID_TO_BUCKET_NAME: Record<string, string> = {
  'gemini-3.1-pro': '3.1 Pro',
  'gemini-3.1-flash': '3.1 Flash',
  'gemini-3.1-flash-lite': '3.1 Flash Lite',
  'gemini-3.0-pro': '3.0 Pro',
  'gemini-3.0-flash': '3.0 Flash',
  'gemini-2.5-pro': 'Pro',
  'gemini-2.5-flash': 'Flash',
  'gemini-2.5-flash-lite': 'Flash Lite',
  'gemini-2.0-pro': '2.0 Pro',
  'gemini-2.0-flash': '2.0 Flash',
  'gemini-2.0-flash-lite': '2.0 Flash Lite',
  'gemini-1.5-pro': '1.5 Pro',
  'gemini-1.5-flash': '1.5 Flash',
  'gemini-exp': 'Exp',
  'gemini-experimental': 'Exp'
}

function humanizeModelId(modelId: string): string {
  const withoutPrefix = modelId.replace(/^gemini-/i, '')
  return withoutPrefix
    .split('-')
    .map((part) => (part.length > 0 ? part[0]!.toUpperCase() + part.slice(1) : part))
    .join(' ')
}

export function getBucketName(modelId: string): string {
  return Object.hasOwn(MODEL_ID_TO_BUCKET_NAME, modelId)
    ? MODEL_ID_TO_BUCKET_NAME[modelId]!
    : humanizeModelId(modelId)
}

export function buildRateLimitBucket(b: {
  remainingFraction: number
  resetTime: string
  modelId: string
}): RateLimitBucket {
  const usedPercent = Number.isFinite(b.remainingFraction)
    ? Math.min(100, Math.max(0, Math.round((1 - b.remainingFraction) * 100)))
    : 0
  const resetsAtTime =
    typeof b.resetTime === 'string' ? new Date(b.resetTime).getTime() : Number.NaN
  return {
    name: getBucketName(b.modelId),
    usedPercent,
    // retrieveUserQuota omits window length; 0 marks unknown duration rather than assuming 60m.
    windowMinutes: 0,
    resetsAt: Number.isFinite(resetsAtTime) && resetsAtTime > 0 ? resetsAtTime : null,
    resetDescription: null
  }
}

export function deduplicateBuckets(
  buckets: (RateLimitBucket & { modelId: string })[]
): RateLimitBucket[] {
  const result: (RateLimitBucket & { modelId: string })[] = []
  const seenKeys = new Map<string, number>()
  for (const b of buckets) {
    // Key by bucket name and reset so distinct models sharing 0% usage stay separate, while aliases
    // mapping to the same bucket name (e.g. gemini-exp / gemini-experimental) still collapse.
    const key = `${b.name.toLowerCase()}\0${b.resetsAt}`
    const existingIndex = seenKeys.get(key)
    if (existingIndex === undefined) {
      seenKeys.set(key, result.length)
      result.push(b)
      continue
    }
    const existing = result[existingIndex]!
    const currentFinite = Number.isFinite(b.usedPercent)
    const existingFinite = Number.isFinite(existing.usedPercent)
    if (currentFinite && !existingFinite) {
      result[existingIndex] = b
      continue
    }
    if (!currentFinite && existingFinite) {
      continue
    }
    if (currentFinite && existingFinite) {
      if (b.usedPercent > existing.usedPercent) {
        result[existingIndex] = b
        continue
      }
      if (b.usedPercent < existing.usedPercent) {
        continue
      }
    }
    const existingInMap = Object.hasOwn(MODEL_ID_TO_BUCKET_NAME, existing.modelId)
    const currentInMap = Object.hasOwn(MODEL_ID_TO_BUCKET_NAME, b.modelId)
    if (
      (currentInMap && !existingInMap) ||
      (currentInMap === existingInMap && b.modelId.length < existing.modelId.length)
    ) {
      result[existingIndex] = b
    }
  }
  return result.map(({ modelId: _id, ...rest }) => rest)
}

export function deriveSessionSummary(buckets: RateLimitBucket[]): RateLimitWindow | null {
  return deriveMostConstrainedWindow(buckets)
}
