import React from 'react'
import { useRepoMarkColor, type RepoMarkRepo } from '@/components/repo/RepoMark'
import { cn } from '@/lib/class-names'
import { crewTileColor, useCrewFace } from './crew-face'
import { WorkspaceMark } from './WorkspaceMark'
import type { CrewMood } from './crew-voice'

const MOOD_DOT_CLASS: Record<Exclude<CrewMood, 'idle'>, string> = {
  needs: 'bg-agent-question',
  failed: 'bg-destructive',
  working: 'bg-agent-working'
}

/** One piece of work's face on its project's color, wearing its state. */
export function CrewFace({
  worktree,
  project,
  mood,
  picture,
  className
}: {
  worktree: Parameters<typeof useCrewFace>[0]
  project: RepoMarkRepo | null | undefined
  mood: CrewMood
  /** A bot's own picture, in place of the workspace's mark. */
  picture?: React.ReactNode
  className?: string
}): React.JSX.Element {
  const face = useCrewFace(worktree)
  const color = useRepoMarkColor(project)
  return (
    <span className={cn('relative shrink-0', className)} aria-hidden="true">
      {picture ?? (
        <WorkspaceMark id={face} color={crewTileColor(color)} className="size-8 rounded-lg" />
      )}
      {mood === 'idle' ? null : (
        <span
          className={cn(
            'absolute -top-0.5 -right-0.5 size-2.5 rounded-full ring-2 ring-worktree-sidebar',
            MOOD_DOT_CLASS[mood]
          )}
        />
      )}
    </span>
  )
}
