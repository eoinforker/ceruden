import { useEffect } from 'react'
import type { GitUpstreamStatus } from '../../../../../../shared/git/status/git-status-types'
import type { SourceControlWorktreeOperationState } from '../panel/use-worktree-operation-state'
import type { CerudenRebaseMarker } from '../panel/worktree-operation-store'
import { cerudenRebaseMarkerIsRetired, cerudenRebaseMarkerMatches } from './ceruden-rebase-marker'

/** After Ceruden's own rebase, hide Pull/Sync/FF/Push while the branch still diverges from the same tip. */
export function useCerudenRebaseMarker({
  branchName,
  operationStore,
  cerudenRebase,
  remoteStatus
}: {
  branchName: string
  operationStore: SourceControlWorktreeOperationState['operationStore']
  cerudenRebase: CerudenRebaseMarker | null
  remoteStatus: GitUpstreamStatus | undefined
}): boolean {
  const applies =
    cerudenRebase !== null && cerudenRebaseMarkerMatches(cerudenRebase, branchName, remoteStatus)
  const retired =
    cerudenRebase !== null && cerudenRebaseMarkerIsRetired(cerudenRebase, branchName, remoteStatus)
  // Readings right after the rebase are still pre-rebase ones; only a seen match arms mismatch retirement.
  const promote = applies && cerudenRebase?.state === 'done'
  const matchedBehind = remoteStatus?.behind
  useEffect(() => {
    const current = operationStore.getState().cerudenRebase
    if (retired) {
      operationStore.setState({ cerudenRebase: null })
    } else if (promote && current) {
      operationStore.setState({
        cerudenRebase: { ...current, state: 'active', behind: matchedBehind }
      })
    }
  }, [matchedBehind, operationStore, promote, retired])
  return applies && !retired
}
