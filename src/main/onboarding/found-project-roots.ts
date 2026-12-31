import os from 'node:os'
import path from 'node:path'
import { resolveGitCommonDirectory } from '../../shared/git/metadata/git-common-directory'
import { isAgentScratchRepoRootPath } from '../../shared/worktree/visibility/agent-scratch-worktrees'

const MAX_FOLDERS = 200

/** The main checkout behind each folder an agent has worked in; folders outside a repo are left out. */
export async function findProjectRoots(
  folders: unknown,
  home = os.homedir()
): Promise<Record<string, string>> {
  const wanted = Array.isArray(folders)
    ? [...new Set(folders.filter((folder) => typeof folder === 'string'))].slice(0, MAX_FOLDERS)
    : []
  const found = await Promise.all(
    wanted.map(async (folder) => [folder, await mainCheckout(folder, home)] as const)
  )
  return Object.fromEntries(found.filter((entry): entry is [string, string] => entry[1] !== null))
}

async function mainCheckout(folder: string, home: string): Promise<string | null> {
  // Reading a network or WSL share can hang, or start a stopped distro.
  if (!path.isAbsolute(folder) || /^[\\/]{2}/.test(folder)) {
    return null
  }
  let current = path.resolve(folder)
  while (current !== home && current !== path.dirname(current)) {
    // A deleted worktree inside a repo reads as missing and resolves to that repo.
    const common = await resolveGitCommonDirectory(current).catch(() => null)
    if (common) {
      const root = path.basename(common) === '.git' ? path.dirname(common) : current
      return root === home || isAgentScratchRepoRootPath(root) ? null : root
    }
    current = path.dirname(current)
  }
  return null
}
