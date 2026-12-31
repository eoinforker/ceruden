// Adapted from can1357/oh-my-pi (MIT, see resources/licenses/oh-my-pi/LICENSE)
// and Ceruden design, hygiene, and open-weight runner modules.

import type { SecurityConfidence, SecurityFindingStatus, SecuritySeverity } from './contracts'

export const SEVERITY_RANK: Record<SecuritySeverity, number> = {
  critical: 0,
  high: 1,
  medium: 2,
  low: 3,
  info: 4
}

export const CONFIDENCE_RANK: Record<SecurityConfidence, number> = {
  high: 0,
  medium: 1,
  low: 2
}

export const STATUS_RANK: Record<SecurityFindingStatus, number> = {
  confirmed: 0,
  open: 1,
  hypothesis: 2
}

export function parseSecuritySeverityScore(value: unknown): number | undefined {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : undefined
  }
  if (typeof value === 'string') {
    const trimmed = value.trim()
    if (!trimmed) {
      return undefined
    }
    const parsed = Number(trimmed)
    return Number.isFinite(parsed) ? parsed : undefined
  }
  return undefined
}

export function mapSeverity(
  score: number | undefined,
  level: string | undefined
): SecuritySeverity {
  if (score !== undefined) {
    if (score >= 9) {
      return 'critical'
    }
    if (score >= 7) {
      return 'high'
    }
    if (score >= 4) {
      return 'medium'
    }
    if (score > 0) {
      return 'low'
    }
    return 'info'
  }
  switch (level?.trim().toLowerCase()) {
    case 'error':
      return 'high'
    case 'warning':
      return 'medium'
    case 'note':
      return 'low'
    case undefined:
    default:
      return 'info'
  }
}

export function mapStoreSeverity(level: unknown, score: number | undefined): SecuritySeverity {
  if (typeof level === 'string') {
    switch (level.trim().toLowerCase()) {
      case 'critical':
        return 'critical'
      case 'high':
        return 'high'
      case 'medium':
        return 'medium'
      case 'low':
        return 'low'
      case 'info':
      case 'informational':
        return 'info'
      default:
        break
    }
  }
  return mapSeverity(score, undefined)
}

export function mapConfidence(value: unknown, fallbackPrecision?: unknown): SecurityConfidence {
  const raw =
    typeof value === 'string'
      ? value
      : typeof fallbackPrecision === 'string'
        ? fallbackPrecision
        : ''
  switch (raw.trim().toLowerCase()) {
    case 'high':
    case 'very-high':
      return 'high'
    case 'low':
      return 'low'
    case 'medium':
    default:
      return 'medium'
  }
}

export function mapFindingStatus(validation: unknown, status: unknown): SecurityFindingStatus {
  const interpret = (raw: unknown): SecurityFindingStatus | undefined => {
    if (typeof raw !== 'string') {
      return undefined
    }
    switch (raw.trim().toLowerCase()) {
      case 'confirmed':
      case 'validated':
      case 'verified':
      case 'true_positive':
        return 'confirmed'
      case 'hypothesis':
      case 'unvalidated':
      case 'unverified':
      case 'partial':
      case 'rejected':
      case 'suspected':
      case 'tentative':
      case 'needs_review':
        return 'hypothesis'
      case 'open':
        return 'open'
      default:
        return undefined
    }
  }
  return interpret(validation) ?? interpret(status) ?? 'open'
}

export function toSarifLevel(severity: SecuritySeverity): 'error' | 'warning' | 'note' | 'none' {
  switch (severity) {
    case 'critical':
    case 'high':
      return 'error'
    case 'medium':
      return 'warning'
    case 'low':
      return 'note'
    case 'info':
      return 'none'
  }
}
