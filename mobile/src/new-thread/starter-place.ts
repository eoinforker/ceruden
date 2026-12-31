import { LOCAL_EXECUTION_HOST_ID } from '../../../src/shared/execution-host/execution-host'
import { STARTER_WORKSPACE_NAME } from '../../../src/shared/folder-workspaces/starter-workspace'
import { getRepoMainWorktreeId } from '../../../src/shared/worktree/id'
import { worktreeDisplayNameWrite } from '../host-screen/host-screen-operations'
import type { MobileWorkspaceRepo } from '../new-workspace/creation/forms/new-worktree-modal-types'
import {
  createHostFolderProject,
  readHostDefaultCreateParent,
  setHostProjectIcon
} from '../project-admission/project-admission-operations'
import { newTabRepoListRead } from '../session/agent-launch/mobile-runtime-repo-operations'
import type { RpcClient } from '../transport/rpc/rpc-client-contract'
import type { NewThreadPlace } from './new-thread-places'

const NAME_TRIES = 20

/** The main workspace of a project the computer itself just gained, before any list shows it. */
export function placeOfAddedProject(
  hostId: string,
  repo: MobileWorkspaceRepo,
  workspace = repo.displayName
): NewThreadPlace {
  const worktreeId = getRepoMainWorktreeId({
    id: repo.id,
    path: repo.path,
    kind: repo.kind,
    folderUpgradeGitRootPath: undefined
  })
  return {
    key: [hostId, LOCAL_EXECUTION_HOST_ID, repo.id].join('\n'),
    hostId,
    exec: LOCAL_EXECUTION_HOST_ID,
    owner: LOCAL_EXECUTION_HOST_ID,
    repoId: repo.id,
    worktreeId,
    project: repo.displayName,
    workspace,
    branch: ''
  }
}

/** Makes the starter workspace again on a computer whose owner removed it. */
export async function createStarterPlace(
  client: RpcClient,
  hostId: string
): Promise<NewThreadPlace | null> {
  const [parentPath, listed] = await Promise.all([
    readHostDefaultCreateParent(client),
    newTabRepoListRead.request(client).then((reply) => newTabRepoListRead.interpret(reply))
  ])
  const known = new Set(listed.map((repo) => repo.id))
  for (let index = 1; index <= NAME_TRIES; index++) {
    const name = index === 1 ? 'Home' : `Home ${index}`
    const repo = await createHostFolderProject(client, parentPath, name)
    // A folder with files, or one that is already a project, is somebody's: try the next name.
    if (!repo || known.has(repo.id)) {
      continue
    }
    const place = placeOfAddedProject(hostId, repo, STARTER_WORKSPACE_NAME)
    worktreeDisplayNameWrite.interpret(
      await worktreeDisplayNameWrite.request(client, {
        worktree: `id:${place.worktreeId}`,
        displayName: STARTER_WORKSPACE_NAME
      })
    )
    // Its house is decoration: a computer that refuses it still starts the thread.
    await setHostProjectIcon(client, repo.id, 'House').catch(() => undefined)
    return place
  }
  return null
}
