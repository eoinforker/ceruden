import type { CSSProperties } from 'react'
import { useRepoMarkColor } from '@/components/repo/RepoMark'
import { useActiveWorktree } from '@/store/workspaces/selection/use-selected-worktree'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { projectWallFor } from './project-wall'

type WallStyle = CSSProperties & { '--shell-wall': string }

/** The open project's wall as a CSS variable for the frame, or undefined when it shouldn't show. */
export function useProjectWall(framesWorkspace: boolean): WallStyle | undefined {
  const enabled = useAppStoreKey('settings', (settings) => settings?.projectWalls === true)
  const worktree = useActiveWorktree()
  const repo = useAppStoreKey(
    'repos',
    (repos) => repos.find((candidate) => candidate.id === worktree?.repoId) ?? null
  )
  const color = useRepoMarkColor(repo)
  return enabled && framesWorkspace
    ? { '--shell-wall': `url("${projectWallFor(color)}")` }
    : undefined
}
