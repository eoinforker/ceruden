import React, { useId } from 'react'
import { cn } from '@/lib/class-names'
import { RepoIconGlyph } from './repo-icon'
import { useRepoMarkAppearance, useRepoMarkColor, type RepoMarkRepo } from './RepoMark'
import { DEFAULT_REPO_BADGE_COLOR } from '../../../../shared/repository/appearance/repo-badge-color'

/** A project as a folder in its color, with its letters, icon, emoji or picture on the front. */
export function ProjectFolder({
  repo,
  className
}: {
  repo: RepoMarkRepo
  className?: string
}): React.JSX.Element {
  const front = useId()
  const { icon } = useRepoMarkAppearance(repo)
  const base = useRepoMarkColor(repo) ?? DEFAULT_REPO_BADGE_COLOR
  const ink = `oklch(from ${base} 0.28 min(c, 0.08) h)`
  return (
    <span aria-hidden="true" className={cn('relative block size-6 shrink-0', className)}>
      <svg viewBox="1 3 30 27" className="absolute inset-0 size-full">
        <defs>
          <linearGradient id={front} x1="0" y1="0" x2="0" y2="1">
            <stop style={{ stopColor: `oklch(from ${base} 0.82 min(c, 0.13) h)` }} />
            <stop offset="1" style={{ stopColor: `oklch(from ${base} 0.7 min(c, 0.16) h)` }} />
          </linearGradient>
        </defs>
        <path
          d="M2 8a4 4 0 0 1 4-4h5.6a4 4 0 0 1 2.9 1.2L16 6.8A4 4 0 0 0 18.9 8H26a4 4 0 0 1 4 4v12H2Z"
          style={{ fill: `oklch(from ${base} 0.56 min(c, 0.15) h)` }}
        />
        <rect x="5" y="9" width="22" height="12" rx="2" style={{ fill: 'oklch(0.99 0.01 90)' }} />
        <path
          d="M2 16a4 4 0 0 1 4-4h20a4 4 0 0 1 4 4v9a4 4 0 0 1-4 4H6a4 4 0 0 1-4-4Z"
          fill={`url(#${front})`}
        />
      </svg>
      <span
        className="absolute inset-x-0 top-[37%] bottom-[8%] flex items-center justify-center text-[9.5px] leading-none font-bold"
        style={{ color: ink }}
      >
        {icon.type === 'letters' ? (
          icon.text.slice(0, 2)
        ) : (
          <RepoIconGlyph
            repoIcon={icon}
            color={ink}
            className={cn('rounded-[2px]', icon.type === 'emoji' ? 'text-[11px]' : 'size-3')}
            iconClassName="size-2.5"
          />
        )}
      </span>
    </span>
  )
}
