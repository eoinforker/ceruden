import React from 'react'
import type { WorktreeCardController } from '../controller/use-worktree-card-controller'
import { useWorktreeCardTitleStatus } from '../surface/worktree-card-title-status'
import { CrewFace } from './CrewFace'
import { crewMood } from './crew-voice'

/** The card as a teammate: its face, then everything the card already says. */
export function WorktreeCardCrew({
  card,
  children
}: {
  card: WorktreeCardController
  children: React.ReactNode
}): React.JSX.Element {
  const mood = crewMood(useWorktreeCardTitleStatus())
  return (
    <div className="flex items-start gap-2.5" data-worktree-crew={mood}>
      <CrewFace worktree={card.worktree} project={card.repo} mood={mood} className="mt-px" />
      <div className="flex min-h-8 min-w-0 flex-1 flex-col justify-center">{children}</div>
    </div>
  )
}
