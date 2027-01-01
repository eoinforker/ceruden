import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import type { PrWatchTarget } from '../../../shared/git/pr-watch-types'
import { parseGhPrViewJson, type PrWatchSnapshot } from './pr-watch-diff'

const execFileAsync = promisify(execFile)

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
  const args = ['pr', 'view', String(target.prNumber), '--json', GH_VIEW_JSON_FIELDS]
  if (target.repoSlug && /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(target.repoSlug)) {
    args.push('--repo', target.repoSlug)
  }
  const { stdout } = await execFileAsync('gh', args, {
    cwd: target.repoPath || undefined,
    shell: false,
    timeout: GH_VIEW_TIMEOUT_MS,
    maxBuffer: GH_VIEW_MAX_BUFFER_BYTES,
    windowsHide: true,
    signal
  })
  return parseGhPrViewJson(typeof stdout === 'string' ? stdout : String(stdout))
}
