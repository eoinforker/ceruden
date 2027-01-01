import { runProcess } from '@ceruden/process-host'
import type { PrWatchTarget } from '../../../shared/git/pr-watch-types'
import { parseGhPrViewJson, type PrWatchSnapshot } from './pr-watch-diff'

const GH_VIEW_TIMEOUT_MS = 20_000
const GH_VIEW_MAX_BUFFER_BYTES = 2 * 1024 * 1024
const GH_VIEW_JSON_FIELDS = 'state,mergeable,statusCheckRollup,reviews,comments,url,title'

export type PrWatchGhRunner = (
  target: PrWatchTarget,
  signal: AbortSignal
) => Promise<PrWatchSnapshot>

/** Runs `gh pr view` safely with `shell: false` and explicit field selection. */
export async function defaultRunGhPrView(
  target: PrWatchTarget,
  signal: AbortSignal
): Promise<PrWatchSnapshot> {
  if (signal.aborted) {
    throw new DOMException('The operation was aborted.', 'AbortError')
  }
  const args = ['pr', 'view', String(target.prNumber), '--json', GH_VIEW_JSON_FIELDS]
  if (target.repoSlug && /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(target.repoSlug)) {
    args.push('--repo', target.repoSlug)
  }
  const result = await runProcess({
    program: 'gh',
    args,
    cwd: target.repoPath || undefined,
    timeoutMs: GH_VIEW_TIMEOUT_MS,
    maxOutputBytes: GH_VIEW_MAX_BUFFER_BYTES,
    signal
  })
  if (signal.aborted) {
    throw new DOMException('The operation was aborted.', 'AbortError')
  }
  if (result.timedOut) {
    throw new Error('gh pr view timed out')
  }
  if (result.code !== 0) {
    throw new Error(
      result.stderr.trim() || `gh pr view exited with code ${result.code ?? 'unknown'}`
    )
  }
  return parseGhPrViewJson(result.stdout)
}
