import { access } from 'node:fs/promises'
import { parseWslUncPath } from '../../../shared/file-access/wsl-paths'
import type { PrWatchTarget } from '../../../shared/git/pr-watch-types'
import { ownerRepoFromPullRequestUrl } from '../../github/client/github-exec-scope'
import { githubHostExecOptions } from '../../github/repositories/github-repository-host'
import {
  ghRepoExecOptions,
  githubRepoContext
} from '../../github/repositories/github-repository-identity'
import { ghExecFileAsync } from '../command-runner/hosted-cli/gh-exec-file'
import { extractExecError } from '../command-runner/process-capture/exec-error'
import { parseGhPrViewJson, type PrWatchSnapshot } from './pr-watch-diff'

const GH_VIEW_TIMEOUT_MS = 20_000
const GH_VIEW_MAX_BUFFER_BYTES = 2 * 1024 * 1024
const GH_VIEW_JSON_FIELDS = 'state,mergeable,statusCheckRollup,reviews,comments,url,title'
const REPO_SLUG_PATTERN = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/

export type PrWatchGhRunner = (
  target: PrWatchTarget,
  signal: AbortSignal
) => Promise<PrWatchSnapshot>

/** Runs `gh pr view` through Ceruden's hosted CLI runner (bound accounts, WSL, and remote workspaces). */
export async function defaultRunGhPrView(
  target: PrWatchTarget,
  signal: AbortSignal
): Promise<PrWatchSnapshot> {
  if (signal.aborted) {
    throw new DOMException('The operation was aborted.', 'AbortError')
  }
  const parsedPrUrl = target.prUrl ? ownerRepoFromPullRequestUrl(target.prUrl) : null
  const repoSlug =
    target.repoSlug && REPO_SLUG_PATTERN.test(target.repoSlug)
      ? target.repoSlug
      : parsedPrUrl
        ? `${parsedPrUrl.owner}/${parsedPrUrl.repo}`
        : null

  const args = ['pr', 'view', String(target.prNumber), '--json', GH_VIEW_JSON_FIELDS]
  if (repoSlug) {
    args.push('--repo', repoSlug)
  }

  const wslDistro = target.repoPath ? parseWslUncPath(target.repoPath)?.distro : undefined
  const localPathAvailable =
    Boolean(target.repoPath) &&
    (Boolean(wslDistro) ||
      (await access(target.repoPath).then(
        () => true,
        () => false
      )))
  // Remote SSH paths do not exist locally; omit cwd when --repo identifies the target PR.
  const context = githubRepoContext(
    target.repoPath,
    !localPathAvailable && repoSlug ? 'remote' : null,
    wslDistro ? { wslDistro } : {}
  )
  const repoExecOptions = ghRepoExecOptions(context)
  const hostExecOptions = githubHostExecOptions(parsedPrUrl)

  try {
    const { stdout } = await ghExecFileAsync(args, {
      ...repoExecOptions,
      ...hostExecOptions,
      timeout: GH_VIEW_TIMEOUT_MS,
      maxBuffer: GH_VIEW_MAX_BUFFER_BYTES,
      idempotent: true,
      signal
    })
    if (signal.aborted) {
      throw new DOMException('The operation was aborted.', 'AbortError')
    }
    return parseGhPrViewJson(stdout)
  } catch (error) {
    if (signal.aborted) {
      throw new DOMException('The operation was aborted.', 'AbortError')
    }
    const { stderr } = extractExecError(error)
    if (stderr.trim()) {
      throw new Error(stderr.trim())
    }
    throw error
  }
}
