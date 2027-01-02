import { createHash } from 'node:crypto'
import type { PrWatchPrState } from '../../../shared/git/pr-watch-types'

export type PrWatchFailingCheck = {
  readonly key: string
  readonly name: string
  readonly conclusion: string
  readonly url?: string
}

export type PrWatchReviewItem = {
  readonly key: string
  readonly author: string
  readonly kind: 'review' | 'comment'
  readonly state?: string
  readonly body: string
  readonly createdAt?: string
}

export type PrWatchSnapshot = {
  readonly state: PrWatchPrState
  readonly mergeable: 'MERGEABLE' | 'CONFLICTING' | 'UNKNOWN'
  readonly title: string | null
  readonly url: string | null
  readonly failingChecks: readonly PrWatchFailingCheck[]
  readonly reviewItems: readonly PrWatchReviewItem[]
}

export type PrWatchDiffResult = {
  readonly nextSeenKeys: ReadonlySet<string>
  readonly newFailingChecks: readonly PrWatchFailingCheck[]
  readonly newReviewItems: readonly PrWatchReviewItem[]
  readonly newConflict: boolean
  readonly shouldStop: boolean
  readonly stopReason: string | null
}

const FAILING_CONCLUSIONS = new Set([
  'FAILURE',
  'TIMED_OUT',
  'CANCELLED',
  'ACTION_REQUIRED',
  'STARTUP_FAILURE',
  'STALE'
])

const FAILING_STATES = new Set(['FAILURE', 'ERROR'])

function shortHash(value: string): string {
  return createHash('sha256').update(value).digest('hex').slice(0, 12)
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return null
  }
  const record: Record<string, unknown> = {}
  for (const [key, entry] of Object.entries(value)) {
    record[key] = entry
  }
  return record
}

function asString(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

function normalizePrState(raw: unknown): PrWatchPrState {
  const upper = asString(raw).toUpperCase()
  if (upper === 'MERGED') {
    return 'MERGED'
  }
  if (upper === 'CLOSED') {
    return 'CLOSED'
  }
  return 'OPEN'
}

function normalizeMergeable(raw: unknown): 'MERGEABLE' | 'CONFLICTING' | 'UNKNOWN' {
  const upper = asString(raw).toUpperCase()
  if (upper === 'CONFLICTING') {
    return 'CONFLICTING'
  }
  if (upper === 'MERGEABLE') {
    return 'MERGEABLE'
  }
  return 'UNKNOWN'
}

function extractAuthorLogin(rawAuthor: unknown): string {
  const record = asRecord(rawAuthor)
  const login = asString(record?.login)
  return login || 'reviewer'
}

function parseStatusCheckRollup(rawRollup: unknown): PrWatchFailingCheck[] {
  if (!Array.isArray(rawRollup)) {
    return []
  }
  const failing: PrWatchFailingCheck[] = []
  for (const entry of rawRollup) {
    const rec = asRecord(entry)
    if (!rec) {
      continue
    }
    const name = asString(rec.name) || asString(rec.context) || 'Unnamed check'
    const conclusion = asString(rec.conclusion).toUpperCase()
    const state = asString(rec.state).toUpperCase()
    const status = asString(rec.status).toUpperCase()
    const isFailure =
      FAILING_CONCLUSIONS.has(conclusion) ||
      (conclusion === '' && FAILING_STATES.has(state)) ||
      (conclusion === '' && status === 'COMPLETED' && FAILING_STATES.has(state))
    if (!isFailure) {
      continue
    }
    const outcome = conclusion || state || 'FAILURE'
    const url = asString(rec.detailsUrl) || asString(rec.targetUrl) || undefined
    const key = `check:${name}:${outcome}:${url ?? ''}`
    failing.push({ key, name, conclusion: outcome, ...(url ? { url } : {}) })
  }
  return failing
}

function parseReviewsAndComments(rawReviews: unknown, rawComments: unknown): PrWatchReviewItem[] {
  const items: PrWatchReviewItem[] = []
  if (Array.isArray(rawReviews)) {
    for (const entry of rawReviews) {
      const rec = asRecord(entry)
      if (!rec) {
        continue
      }
      const state = asString(rec.state).toUpperCase()
      const body = asString(rec.body)
      const isActionableReview =
        state === 'CHANGES_REQUESTED' || (state === 'COMMENTED' && body !== '')
      if (!isActionableReview) {
        continue
      }
      const author = extractAuthorLogin(rec.author)
      const id = asString(rec.id)
      const createdAt = asString(rec.submittedAt) || asString(rec.createdAt) || undefined
      const key = id
        ? `review:${id}:${state}`
        : `review:${author}:${state}:${createdAt ?? ''}:${shortHash(body)}`
      items.push({
        key,
        author,
        kind: 'review',
        state,
        body,
        ...(createdAt ? { createdAt } : {})
      })
    }
  }

  if (Array.isArray(rawComments)) {
    for (const entry of rawComments) {
      const rec = asRecord(entry)
      if (!rec) {
        continue
      }
      const body = asString(rec.body)
      if (body === '') {
        continue
      }
      const author = extractAuthorLogin(rec.author)
      const id = asString(rec.id)
      const createdAt = asString(rec.createdAt) || undefined
      const key = id ? `comment:${id}` : `comment:${author}:${createdAt ?? ''}:${shortHash(body)}`
      items.push({
        key,
        author,
        kind: 'comment',
        body,
        ...(createdAt ? { createdAt } : {})
      })
    }
  }
  return items
}

export function parseGhPrViewJson(stdout: string): PrWatchSnapshot {
  const parsed: unknown = JSON.parse(stdout)
  const rec = asRecord(parsed)
  if (!rec) {
    throw new Error('Unexpected gh pr view output shape')
  }
  const title = asString(rec.title) || null
  const url = asString(rec.url) || null
  return {
    state: normalizePrState(rec.state),
    mergeable: normalizeMergeable(rec.mergeable),
    title,
    url,
    failingChecks: parseStatusCheckRollup(rec.statusCheckRollup),
    reviewItems: parseReviewsAndComments(rec.reviews, rec.comments)
  }
}

export const PR_WATCH_CONFLICT_SIGNATURE = 'conflict:CONFLICTING'

/**
 * Computes actionable PR failures, review comments, and conflict state.
 * Pre-existing failing checks and merge conflicts trigger an initial wake on watch start;
 * historical review comments are baselined so only newly arriving review feedback wakes the agent.
 */
export function diffPrWatchSnapshot(
  previousSeenKeys: ReadonlySet<string>,
  snapshot: PrWatchSnapshot,
  isInitialBaseline: boolean
): PrWatchDiffResult {
  const nextSeenKeys = new Set<string>(previousSeenKeys)

  if (snapshot.state === 'MERGED' || snapshot.state === 'CLOSED') {
    return {
      nextSeenKeys,
      newFailingChecks: [],
      newReviewItems: [],
      newConflict: false,
      shouldStop: true,
      stopReason: snapshot.state === 'MERGED' ? 'PR merged' : 'PR closed'
    }
  }

  const newFailingChecks: PrWatchFailingCheck[] = []
  for (const check of snapshot.failingChecks) {
    if (!nextSeenKeys.has(check.key)) {
      nextSeenKeys.add(check.key)
      newFailingChecks.push(check)
    }
  }

  const newReviewItems: PrWatchReviewItem[] = []
  for (const item of snapshot.reviewItems) {
    if (!nextSeenKeys.has(item.key)) {
      nextSeenKeys.add(item.key)
      if (!isInitialBaseline) {
        newReviewItems.push(item)
      }
    }
  }

  let newConflict = false
  if (snapshot.mergeable === 'CONFLICTING') {
    if (!nextSeenKeys.has(PR_WATCH_CONFLICT_SIGNATURE)) {
      nextSeenKeys.add(PR_WATCH_CONFLICT_SIGNATURE)
      newConflict = true
    }
  } else if (snapshot.mergeable === 'MERGEABLE') {
    // Allow alerting again only if a previously resolved conflict later returns.
    nextSeenKeys.delete(PR_WATCH_CONFLICT_SIGNATURE)
  }

  return {
    nextSeenKeys,
    newFailingChecks,
    newReviewItems,
    newConflict,
    shouldStop: false,
    stopReason: null
  }
}

function truncateExcerpt(text: string, maxLength = 180): string {
  const singleLine = text.replace(/\s+/g, ' ').trim()
  if (singleLine.length <= maxLength) {
    return singleLine
  }
  return `${singleLine.slice(0, maxLength - 3)}...`
}

export function buildPrWatchWakeSummary(
  prNumber: number,
  diff: Pick<PrWatchDiffResult, 'newFailingChecks' | 'newReviewItems' | 'newConflict'>
): string {
  const lines: string[] = [`PR #${prNumber} update detected while watching:`]
  if (diff.newFailingChecks.length > 0) {
    lines.push('Failing CI checks:')
    for (const check of diff.newFailingChecks.slice(0, 6)) {
      const urlSuffix = check.url ? ` (${check.url})` : ''
      lines.push(`- ${check.name}: ${check.conclusion}${urlSuffix}`)
    }
  }
  if (diff.newReviewItems.length > 0) {
    lines.push('New review feedback:')
    for (const item of diff.newReviewItems.slice(0, 6)) {
      const label = item.state ? `${item.author} (${item.state})` : item.author
      const excerpt = item.body ? `: ${truncateExcerpt(item.body)}` : ''
      lines.push(`- ${label}${excerpt}`)
    }
  }
  if (diff.newConflict) {
    lines.push('Merge status: branch now has merge conflicts with the base branch.')
  }
  lines.push('Please inspect the new items above and address them in this workspace.')
  return lines.join('\n')
}
