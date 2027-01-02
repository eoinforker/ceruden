import { useEffect, useRef, useState } from 'react'
import { motionSafeScrollBehavior } from '@/hooks/theme/usePrefersReducedMotion'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import type { SettingsPageJumpAnchor } from './settings-pages'

type SettingsSectionJumpBarProps = {
  pageId: string
  anchors: readonly SettingsPageJumpAnchor[]
  activeSectionId: string
  scrollElement: HTMLElement | null
  wide?: boolean
}

function findAnchorIdForSection(
  anchors: readonly SettingsPageJumpAnchor[],
  sectionId: string
): string {
  return anchors.find((anchor) => anchor.sectionIds.includes(sectionId))?.id ?? anchors[0]?.id ?? ''
}

export function SettingsSectionJumpBar({
  pageId,
  anchors,
  activeSectionId,
  scrollElement,
  wide = false
}: SettingsSectionJumpBarProps): React.JSX.Element | null {
  const t = useTranslate()
  const barRef = useRef<HTMLDivElement>(null)
  const [activeAnchorId, setActiveAnchorId] = useState(() =>
    findAnchorIdForSection(anchors, activeSectionId)
  )
  const [trackedPageKey, setTrackedPageKey] = useState(`${pageId}\0${activeSectionId}`)
  const pageKey = `${pageId}\0${activeSectionId}`
  if (pageKey !== trackedPageKey) {
    setTrackedPageKey(pageKey)
    setActiveAnchorId(findAnchorIdForSection(anchors, activeSectionId))
  }

  useEffect(() => {
    if (!scrollElement || anchors.length <= 1) {
      return
    }
    const updateActiveFromScroll = (): void => {
      const containerTop = scrollElement.getBoundingClientRect().top
      const barHeight = barRef.current?.getBoundingClientRect().height ?? 0
      const threshold = containerTop + barHeight + 28
      let currentId = anchors[0]?.id ?? ''
      for (const anchor of anchors) {
        for (const sectionId of anchor.sectionIds) {
          const el = scrollElement.querySelector<HTMLElement>(
            `[data-settings-section="${CSS.escape(sectionId)}"]`
          )
          if (el && el.getBoundingClientRect().top <= threshold) {
            currentId = anchor.id
          }
        }
      }
      setActiveAnchorId((previous) => (previous === currentId ? previous : currentId))
    }
    updateActiveFromScroll()
    scrollElement.addEventListener('scroll', updateActiveFromScroll, { passive: true })
    return () => scrollElement.removeEventListener('scroll', updateActiveFromScroll)
  }, [anchors, scrollElement])

  if (anchors.length <= 1) {
    return null
  }

  const jumpToAnchor = (anchor: SettingsPageJumpAnchor): void => {
    setActiveAnchorId(anchor.id)
    if (!scrollElement) {
      return
    }
    const target = scrollElement.querySelector<HTMLElement>(
      `[data-settings-section="${CSS.escape(anchor.targetSectionId)}"]`
    )
    if (!target) {
      return
    }
    const containerRect = scrollElement.getBoundingClientRect()
    const targetRect = target.getBoundingClientRect()
    const barHeight = barRef.current?.getBoundingClientRect().height ?? 0
    const nextTop = Math.max(
      0,
      targetRect.top - containerRect.top + scrollElement.scrollTop - barHeight - 16
    )
    scrollElement.scrollTo({ top: nextTop, behavior: motionSafeScrollBehavior() })
  }

  return (
    <div
      ref={barRef}
      data-settings-jump-bar=""
      className="sticky top-0 z-10 border-b border-border/60 bg-background/95 backdrop-blur-sm"
    >
      <nav
        aria-label={t('settings.navigation.sectionJump', 'Jump to section')}
        className={cn(
          'mx-auto flex w-full items-center gap-1 overflow-x-auto px-3 py-2 scrollbar-sleek sm:px-8',
          wide ? 'max-w-6xl' : 'max-w-[784px]'
        )}
      >
        {anchors.map((anchor) => {
          const isActive = anchor.id === activeAnchorId
          return (
            <button
              key={anchor.id}
              type="button"
              data-active={isActive ? 'true' : undefined}
              aria-current={isActive ? 'location' : undefined}
              onClick={() => jumpToAnchor(anchor)}
              className={cn(
                'h-7 shrink-0 cursor-pointer rounded-full px-2.5 text-xs font-medium whitespace-nowrap outline-none transition-colors focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring',
                isActive
                  ? 'bg-accent text-foreground'
                  : 'text-muted-foreground hover:bg-accent/60 hover:text-foreground'
              )}
            >
              {anchor.title}
            </button>
          )
        })}
      </nav>
    </div>
  )
}
