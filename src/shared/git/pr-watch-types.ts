export type PrWatchTarget = {
  readonly worktreeId: string
  readonly repoPath: string
  readonly prNumber: number
  readonly repoSlug?: string | null
  readonly prUrl?: string | null
}

export type PrWatchPrState = 'OPEN' | 'MERGED' | 'CLOSED'

export type PrWatchStatus = {
  readonly watchKey: string
  readonly worktreeId: string
  readonly repoPath: string
  readonly prNumber: number
  readonly repoSlug: string | null
  readonly prUrl: string | null
  readonly active: boolean
  readonly startedAt: number
  readonly lastCheckedAt: number | null
  readonly lastWokeAt: number | null
  readonly wakeCount: number
  readonly maxWakes: number
  readonly lastError: string | null
  readonly stopReason: string | null
  readonly prState: PrWatchPrState | null
  readonly failingCheckCount: number
  readonly reviewCommentCount: number
  readonly hasMergeConflict: boolean
}

export type PrWatchEvent = {
  readonly watchKey: string
  readonly status: PrWatchStatus | null
  readonly wakeSummary?: string
}

export function buildPrWatchKey(worktreeId: string, prNumber: number): string {
  return `${worktreeId}#${prNumber}`
}
