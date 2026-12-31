// Clean-room MIT safe desktop target adapter for Over-the-Shoulder Share.

import { randomUUID } from 'node:crypto'
import type {
  ShoulderActionRequest,
  ShoulderOpenTargetRequest,
  ShoulderTarget,
  ShoulderTargetAdapter
} from '../../shoulder-sharing'

const MAX_LABEL_CHARS = 80
const MAX_OWNED_TARGETS_PER_SESSION = 8
const ALLOWED_TARGET_KINDS = new Set(['terminal', 'browser', 'preview'])

export function sanitizeShoulderLabel(raw: string | undefined): string {
  if (typeof raw !== 'string') {
    return 'Over-the-shoulder share'
  }
  let out = ''
  for (let i = 0; i < raw.length; i += 1) {
    const code = raw.charCodeAt(i)
    out += code < 0x20 || code === 0x7f ? ' ' : raw[i]!
  }
  const cleaned = out.trim().slice(0, MAX_LABEL_CHARS)
  return cleaned.length > 0 ? cleaned : 'Over-the-shoulder share'
}

function sanitizeTargetUrl(raw: string | undefined): string | undefined {
  if (typeof raw !== 'string' || raw.trim().length === 0) {
    return undefined
  }
  try {
    const parsed = new URL(raw.trim())
    return parsed.protocol === 'http:' || parsed.protocol === 'https:'
      ? parsed.toString()
      : undefined
  } catch {
    return undefined
  }
}

export function createDesktopShoulderAdapter(options: {
  readonly now: () => number
  readonly sessionTargets: Map<string, Map<string, ShoulderTarget>>
  readonly getDesktopTargets?: () => readonly ShoulderTarget[]
}): ShoulderTargetAdapter {
  const { now, sessionTargets, getDesktopTargets } = options

  const listTargets = (sessionId: string): readonly ShoulderTarget[] => {
    const baseTargets = getDesktopTargets?.() ?? [
      {
        id: 'desktop-workspace',
        kind: 'preview',
        label: 'Ceruden desktop workspace',
        createdBySession: false
      }
    ]
    const owned = sessionTargets.get(sessionId)
    return owned ? [...baseTargets, ...owned.values()] : [...baseTargets]
  }

  return {
    listTargets,
    snapshot: (sessionId, snapshotOptions) => {
      const list = listTargets(sessionId)
      const filtered = snapshotOptions?.targetId
        ? list.filter((target) => target.id === snapshotOptions.targetId)
        : list
      return {
        capturedAt: new Date(now()).toISOString(),
        targets: filtered,
        data: { mode: 'over-the-shoulder', targetCount: filtered.length }
      }
    },
    performAction: (_sessionId, action: ShoulderActionRequest) => {
      const type = typeof action.type === 'string' ? action.type.trim().slice(0, 64) : ''
      if (!type) {
        throw new Error('Action type is required.')
      }
      return {
        accepted: true,
        type,
        ...(action.targetId ? { targetId: action.targetId } : {})
      }
    },
    openTarget: (sessionId, request: ShoulderOpenTargetRequest) => {
      if (!ALLOWED_TARGET_KINDS.has(request.kind)) {
        throw new Error('Unsupported share target kind.')
      }
      let owned = sessionTargets.get(sessionId)
      if (!owned) {
        owned = new Map()
        sessionTargets.set(sessionId, owned)
      }
      if (owned.size >= MAX_OWNED_TARGETS_PER_SESSION) {
        throw new Error('Maximum session target limit reached.')
      }
      const safeUrl = sanitizeTargetUrl(request.url)
      const target: ShoulderTarget = {
        id: `share-${randomUUID().slice(0, 8)}`,
        kind: request.kind,
        label: sanitizeShoulderLabel(request.label),
        createdBySession: true,
        ...(safeUrl ? { url: safeUrl } : {})
      }
      owned.set(target.id, target)
      return target
    },
    closeTarget: (sessionId, targetId) => {
      sessionTargets.get(sessionId)?.delete(targetId)
    }
  }
}
