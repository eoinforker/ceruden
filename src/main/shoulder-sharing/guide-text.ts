// Original MIT clean-room implementation of ephemeral over-the-shoulder sharing for Ceruden.

import type { ShoulderShareRole } from './types'

export type ShoulderGuideInput = {
  readonly baseUrl: string
  readonly role: ShoulderShareRole
  readonly label: string
  readonly expiresAt: number
  readonly now: number
  readonly token?: string
  readonly includeTokenInExamples?: boolean
}

function formatDurationMs(remainingMs: number): string {
  const totalSeconds = Math.max(0, Math.floor(remainingMs / 1000))
  const hours = Math.floor(totalSeconds / 3600)
  const minutes = Math.floor((totalSeconds % 3600) / 60)
  const seconds = totalSeconds % 60
  if (hours > 0) {
    return `${hours}h ${String(minutes).padStart(2, '0')}m ${String(seconds).padStart(2, '0')}s`
  }
  if (minutes > 0) {
    return `${minutes}m ${String(seconds).padStart(2, '0')}s`
  }
  return `${seconds}s`
}

export function renderShoulderGuide(input: ShoulderGuideInput): string {
  const base = input.baseUrl.replace(/\/+$/, '')
  const tokenSegment =
    input.includeTokenInExamples === true && input.token ? input.token : '<token>'
  const prefix = `${base}/${tokenSegment}`
  const remaining = formatDurationMs(input.expiresAt - input.now)
  const expiresIso = new Date(input.expiresAt).toISOString()
  const isWrite = input.role === 'write'
  const roleLabel = isWrite ? 'READ-WRITE (write)' : 'READ-ONLY (read)'

  const lines: string[] = [
    `Ceruden Over-the-Shoulder Share: ${input.label}`,
    `Access: ${roleLabel}`,
    `TTL remaining: ${remaining} (expires ${expiresIso})`,
    '',
    'Available endpoints:',
    '  GET    /<token>/          This plain-text guide',
    '  GET    /<token>/status    Session metadata (role, expiry, targets, audit count)',
    '  GET    /<token>/snapshot  Target snapshot (optional ?targetId=<id>)'
  ]

  if (isWrite) {
    lines.push(
      '  POST   /<token>/action               Run a JSON action (body <= 256 KiB)',
      '  POST   /<token>/targets/open         Open a target owned by this share',
      '  DELETE /<token>/targets/<targetId>   Close a target created by this share',
      '  GET    /<token>/audit                Inspect recent audit entries (max 200)',
      '  POST   /<token>/revoke               Revoke this share session immediately'
    )
  } else {
    lines.push(
      '',
      'Note: This token is read-only. Actions, target management, audit logs, and revoke return 403.'
    )
  }

  lines.push(
    '',
    'Examples (replace <token> with your share token if using the placeholder):',
    `  curl -sS "${prefix}/status"`,
    `  curl -sS "${prefix}/snapshot"`
  )

  if (isWrite) {
    lines.push(
      `  curl -sS -X POST -H "Content-Type: application/json" -d '{"type":"ping"}' "${prefix}/action"`,
      `  curl -sS -X POST -H "Content-Type: application/json" -d '{"kind":"browser","label":"Preview"}' "${prefix}/targets/open"`,
      `  curl -sS -X DELETE "${prefix}/targets/<targetId>"`,
      `  curl -sS "${prefix}/audit"`,
      `  curl -sS -X POST "${prefix}/revoke"`
    )
  }

  return `${lines.join('\n')}\n`
}
