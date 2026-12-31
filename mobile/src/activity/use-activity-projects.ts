import { useCallback } from 'react'
import {
  LOCAL_EXECUTION_HOST_ID,
  type ExecutionHostId
} from '../../../src/shared/execution-host/execution-host'
import { getRepoIdFromWorktreeId } from '../../../src/shared/worktree/id'
import type { AgentListRow } from '../agents/agent-list-rows'
import type { RpcClient } from '../transport/rpc/rpc-client-contract'
import { useProjectMarks, type ProjectMark } from '../worktree/repositories/use-project-marks'
import type { ActivityEntry } from './activity-entries'

const execOf = (row: AgentListRow): ExecutionHostId =>
  row.entry.executionHost?.id ?? LOCAL_EXECUTION_HOST_ID

/** Each agent row's project. Reads only the hosts whose rows are listed, and only while `subscribed`. */
export function useActivityProjects(
  entries: readonly ActivityEntry[],
  clients: readonly { hostId: string; client: RpcClient }[],
  subscribed: boolean
): (row: AgentListRow) => ProjectMark {
  const places = entries.flatMap((entry) =>
    entry.kind === 'agent' && !entry.row.entry.bot
      ? [{ hostId: entry.row.hostId, exec: execOf(entry.row) }]
      : []
  )
  const markOf = useProjectMarks(places, clients, subscribed)
  return useCallback(
    (row) =>
      markOf({
        hostId: row.hostId,
        exec: execOf(row),
        repoId: getRepoIdFromWorktreeId(row.entry.worktreeId),
        name: row.entry.repo || row.entry.workspaceName
      }),
    [markOf]
  )
}
