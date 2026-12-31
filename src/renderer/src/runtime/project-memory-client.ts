// A project's memory (`projectMemory.*`), read and changed on the host that owns the workspace.
import type { RuntimeClientTarget } from '../../../shared/remote-runtime/host-catalog/runtime-client-target'
import type {
  ProjectMemoryAdded,
  ProjectMemoryFound
} from '../../../shared/project-memory/project-memory-results'
import { callRuntimeRpc } from './rpc/calls/runtime-rpc-call'

export type ProjectMemoryHome = { target: RuntimeClientTarget; worktree: string }

export const readProjectMemory = ({
  target,
  worktree
}: ProjectMemoryHome): Promise<ProjectMemoryFound> =>
  callRuntimeRpc(target, 'projectMemory.find', { worktree })

export const saveProjectMemory = (
  { target, worktree }: ProjectMemoryHome,
  draft: { topic: string; text: string; replaces?: string }
): Promise<ProjectMemoryAdded> =>
  callRuntimeRpc(target, 'projectMemory.add', {
    worktree,
    by: 'person',
    kind: draft.topic ? 'decision' : 'note',
    text: draft.text,
    ...(draft.topic ? { topic: draft.topic } : {}),
    ...(draft.replaces ? { replaces: draft.replaces } : {})
  })

export const removeProjectMemory = (
  { target, worktree }: ProjectMemoryHome,
  id: string
): Promise<unknown> =>
  callRuntimeRpc(target, 'projectMemory.remove', { worktree, id, by: 'person' })

export const endProjectMemoryClaim = (
  { target, worktree }: ProjectMemoryHome,
  id: string
): Promise<unknown> => callRuntimeRpc(target, 'projectMemory.end', { worktree, id })
