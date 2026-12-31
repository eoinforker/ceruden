import type React from 'react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { X } from 'lucide-react'
import { useTranslate } from '@/i18n/use-translate'
import {
  addGuide,
  computeRulerTicks,
  moveGuide,
  removeGuide,
  type AlignmentGuide,
  type GuideOrientation
} from '../../../../shared/studio'
import './ceruden-studio-panels.css'

const RULER_THICKNESS_PX = 20

export type StudioRulersOverlayProps = {
  visible: boolean
  guides: readonly AlignmentGuide[]
  onGuidesChange: (next: AlignmentGuide[]) => void
}

/** Toggleable CSS-pixel rulers and draggable alignment guides rendered over the preview viewport. */
export function StudioRulersOverlay({
  visible,
  guides,
  onGuidesChange
}: StudioRulersOverlayProps): React.JSX.Element | null {
  const t = useTranslate()
  const rootRef = useRef<HTMLDivElement | null>(null)
  const [size, setSize] = useState({ width: 1200, height: 800 })
  const [draggingId, setDraggingId] = useState<string | null>(null)

  useEffect(() => {
    if (!visible) {
      return
    }
    const el = rootRef.current
    if (!el) {
      return
    }
    const updateSize = (): void => {
      const rect = el.getBoundingClientRect()
      if (rect.width > 0 && rect.height > 0) {
        setSize({ width: Math.round(rect.width), height: Math.round(rect.height) })
      }
    }
    updateSize()
    if (typeof ResizeObserver === 'undefined') {
      return
    }
    const observer = new ResizeObserver(updateSize)
    observer.observe(el)
    return () => observer.disconnect()
  }, [visible])

  const horizontalTicks = useMemo(
    () => computeRulerTicks(Math.max(0, size.width - RULER_THICKNESS_PX), { zoom: 1 }),
    [size.width]
  )
  const verticalTicks = useMemo(
    () => computeRulerTicks(Math.max(0, size.height - RULER_THICKNESS_PX), { zoom: 1 }),
    [size.height]
  )

  if (!visible) {
    return null
  }

  const handleRulerClick = (
    orientation: GuideOrientation,
    event: React.MouseEvent<HTMLDivElement>
  ): void => {
    const rect = event.currentTarget.getBoundingClientRect()
    const rawPos = orientation === 'vertical' ? event.clientX - rect.left : event.clientY - rect.top
    const maxPx =
      orientation === 'vertical'
        ? Math.max(0, size.width - RULER_THICKNESS_PX)
        : Math.max(0, size.height - RULER_THICKNESS_PX)
    onGuidesChange(addGuide(guides, { orientation, positionPx: Math.round(rawPos), maxPx }))
  }

  const handleGuidePointerDown = (
    guide: AlignmentGuide,
    event: React.PointerEvent<HTMLDivElement>
  ): void => {
    event.preventDefault()
    event.stopPropagation()
    setDraggingId(guide.id)
    event.currentTarget.setPointerCapture?.(event.pointerId)
  }

  const handleGuidePointerMove = (
    guide: AlignmentGuide,
    event: React.PointerEvent<HTMLDivElement>
  ): void => {
    if (draggingId !== guide.id) {
      return
    }
    const rootRect = rootRef.current?.getBoundingClientRect()
    if (!rootRect) {
      return
    }
    const rawPos =
      guide.orientation === 'vertical'
        ? event.clientX - rootRect.left - RULER_THICKNESS_PX
        : event.clientY - rootRect.top - RULER_THICKNESS_PX
    const maxPx =
      guide.orientation === 'vertical'
        ? Math.max(0, size.width - RULER_THICKNESS_PX)
        : Math.max(0, size.height - RULER_THICKNESS_PX)
    const snapTargets =
      guide.orientation === 'vertical'
        ? horizontalTicks.ticks.filter((tick) => tick.major).map((tick) => tick.positionPx)
        : verticalTicks.ticks.filter((tick) => tick.major).map((tick) => tick.positionPx)
    onGuidesChange(moveGuide(guides, guide.id, rawPos, { maxPx, snapTargets, snapTolerancePx: 4 }))
  }

  const handleGuidePointerUp = (): void => {
    setDraggingId(null)
  }

  return (
    <div
      ref={rootRef}
      className="ceruden-rulers-overlay"
      data-ceruden-studio-ui="rulers"
      aria-label={t('ceruden.studio.rulers.overlayAria', 'Ceruden Studio CSS pixel rulers')}
    >
      <div
        className="ceruden-ruler-corner"
        title={t('ceruden.studio.rulers.unitsHint', 'CSS px: click rulers to drop guides')}
      >
        px
      </div>

      <div
        className="ceruden-ruler-top"
        role="button"
        tabIndex={0}
        aria-label={t('ceruden.studio.rulers.addVertical', 'Click top ruler to add vertical guide')}
        onClick={(ev) => handleRulerClick('vertical', ev)}
        onKeyDown={(ev) => {
          if (ev.key === 'Enter' || ev.key === ' ') {
            ev.preventDefault()
            onGuidesChange(addGuide(guides, { orientation: 'vertical', positionPx: 120 }))
          }
        }}
      >
        {horizontalTicks.ticks.map((tick) => (
          <div
            key={`hx-${tick.positionPx}`}
            className="ceruden-ruler-tick-x"
            data-major={tick.major ? 'true' : 'false'}
            style={{ left: `${tick.positionPx}px` }}
          >
            {tick.label ? (
              <span className="ceruden-ruler-label" style={{ left: '3px', top: '-8px' }}>
                {tick.label}
              </span>
            ) : null}
          </div>
        ))}
      </div>

      <div
        className="ceruden-ruler-left"
        role="button"
        tabIndex={0}
        aria-label={t(
          'ceruden.studio.rulers.addHorizontal',
          'Click left ruler to add horizontal guide'
        )}
        onClick={(ev) => handleRulerClick('horizontal', ev)}
        onKeyDown={(ev) => {
          if (ev.key === 'Enter' || ev.key === ' ') {
            ev.preventDefault()
            onGuidesChange(addGuide(guides, { orientation: 'horizontal', positionPx: 120 }))
          }
        }}
      >
        {verticalTicks.ticks.map((tick) => (
          <div
            key={`vy-${tick.positionPx}`}
            className="ceruden-ruler-tick-y"
            data-major={tick.major ? 'true' : 'false'}
            style={{ top: `${tick.positionPx}px` }}
          >
            {tick.label ? (
              <span className="ceruden-ruler-label" style={{ left: '2px', top: '2px' }}>
                {tick.label}
              </span>
            ) : null}
          </div>
        ))}
      </div>

      {guides.map((guide) => {
        const isVertical = guide.orientation === 'vertical'
        const posStyle: React.CSSProperties = isVertical
          ? { left: `${guide.positionPx + RULER_THICKNESS_PX}px` }
          : { top: `${guide.positionPx + RULER_THICKNESS_PX}px` }
        return (
          <div
            key={guide.id}
            className="ceruden-guide-line"
            data-orientation={guide.orientation}
            style={posStyle}
            onPointerDown={(ev) => handleGuidePointerDown(guide, ev)}
            onPointerMove={(ev) => handleGuidePointerMove(guide, ev)}
            onPointerUp={handleGuidePointerUp}
            onDoubleClick={() => onGuidesChange(removeGuide(guides, guide.id))}
          >
            <span
              className="ceruden-guide-pill"
              style={isVertical ? { top: '4px', left: '4px' } : { left: '4px', top: '4px' }}
            >
              <span>{`${isVertical ? 'x' : 'y'}:${guide.positionPx}px`}</span>
              <button
                type="button"
                aria-label={t('ceruden.studio.rulers.removeGuide', 'Remove guide')}
                onClick={(ev) => {
                  ev.stopPropagation()
                  onGuidesChange(removeGuide(guides, guide.id))
                }}
              >
                <X className="size-2.5" />
              </button>
            </span>
          </div>
        )
      })}
    </div>
  )
}
