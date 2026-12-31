import type React from 'react'
import { useEffect, useState } from 'react'
import {
  Check,
  Copy,
  LayoutGrid,
  Maximize2,
  MessageSquare,
  Monitor,
  Redo2,
  Ruler,
  Send,
  SlidersHorizontal,
  Smartphone,
  Sparkles,
  Tablet,
  Undo2,
  X
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Separator } from '@/components/ui/separator'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useTranslate } from '@/i18n/use-translate'
import type { StudioToolMode, StudioViewportPreset } from '../../../../shared/studio'
import './studio.css'

export type StudioDeliveryStatus = 'idle' | 'sending' | 'sent' | 'copied'

export type StudioToolbarProps = {
  pageId?: string
  mode: StudioToolMode
  viewport: StudioViewportPreset
  canUndo: boolean
  canRedo: boolean
  pendingEditCount: number
  openCommentCount: number
  canCopyForAgent: boolean
  canSendDirect?: boolean
  targetLabel?: string | null
  deliveryStatus?: StudioDeliveryStatus
  rulersVisible?: boolean
  canvasOpen?: boolean
  onToggleRulers?: () => void
  onToggleCanvas?: () => void
  onModeChange: (mode: StudioToolMode) => void
  onViewportChange: (viewport: StudioViewportPreset) => void
  onUndo: () => void
  onRedo: () => void
  onCopyForAgent: () => Promise<boolean> | boolean
  onClose: () => void
}

export function StudioToolbar({
  pageId,
  mode,
  viewport,
  canUndo,
  canRedo,
  pendingEditCount,
  openCommentCount,
  canCopyForAgent,
  canSendDirect,
  targetLabel = null,
  deliveryStatus,
  rulersVisible = false,
  canvasOpen = false,
  onToggleRulers,
  onToggleCanvas,
  onModeChange,
  onViewportChange,
  onUndo,
  onRedo,
  onCopyForAgent,
  onClose
}: StudioToolbarProps): React.JSX.Element {
  const t = useTranslate()
  const [localCopied, setLocalCopied] = useState(false)

  useEffect(() => {
    if (!localCopied) {
      return
    }
    const timer = window.setTimeout(() => setLocalCopied(false), 1800)
    return () => window.clearTimeout(timer)
  }, [localCopied])

  const effectiveStatus: StudioDeliveryStatus = deliveryStatus ?? (localCopied ? 'copied' : 'idle')
  const isSending = effectiveStatus === 'sending'

  const handlePrimaryAction = async (): Promise<void> => {
    const ok = await onCopyForAgent()
    if (ok && deliveryStatus === undefined) {
      setLocalCopied(true)
    }
  }

  const undoLabel = t('perient.studio.action.undo', 'Undo edit')
  const redoLabel = t('perient.studio.action.redo', 'Redo edit')
  const closeLabel = t('ceruden.studio.action.close', 'Close Ceruden Studio')
  const actionLabel =
    effectiveStatus === 'sending'
      ? t('perient.studio.action.sending', 'Sending…')
      : effectiveStatus === 'sent'
        ? t('perient.studio.action.sentToAgent', 'Sent to agent')
        : effectiveStatus === 'copied'
          ? t('perient.studio.action.copiedToClipboard', 'Copied to clipboard')
          : canSendDirect
            ? t('perient.studio.action.sendToAgent', 'Send to agent')
            : t('perient.studio.action.copyForAgent', 'Copy for agent')
  const actionTooltip = canSendDirect
    ? targetLabel
      ? t('perient.studio.action.sendToTargetTooltip', 'Send edits and screenshot to {{target}}', {
          target: targetLabel
        })
      : t('perient.studio.action.sendToAgentTooltip', 'Send edits and screenshot to active agent')
    : canSendDirect === false
      ? t(
          'perient.studio.action.copyFallbackTooltip',
          'No active agent session, copies edits and notes to clipboard'
        )
      : actionLabel

  const viewportItems: {
    id: StudioViewportPreset
    text: string
    aria: string
    icon: React.ReactNode
  }[] = [
    {
      id: 'fluid',
      text: t('perient.studio.viewport.fluid', 'Fluid'),
      aria: t('perient.studio.viewport.fluidAria', 'Fluid viewport width'),
      icon: <Maximize2 className="size-3" />
    },
    {
      id: 'desktop',
      text: t('perient.studio.viewport.desktop', '1440'),
      aria: t('perient.studio.viewport.desktopAria', 'Desktop 1440×900 viewport'),
      icon: <Monitor className="size-3" />
    },
    {
      id: 'tablet',
      text: t('perient.studio.viewport.tablet', '820'),
      aria: t('perient.studio.viewport.tabletAria', 'Tablet 820×1180 viewport'),
      icon: <Tablet className="size-3" />
    },
    {
      id: 'mobile',
      text: t('perient.studio.viewport.mobile', '390'),
      aria: t('perient.studio.viewport.mobileAria', 'Mobile 390×844 viewport'),
      icon: <Smartphone className="size-3" />
    }
  ]

  return (
    <div
      className="studio-toolbar"
      role="toolbar"
      data-ceruden-studio-page={pageId}
      aria-label={t('ceruden.studio.toolbarAria', 'Ceruden Studio toolbar')}
    >
      <div
        className="studio-segment"
        role="group"
        aria-label={t('perient.studio.mode.groupAria', 'Studio mode')}
      >
        <button
          type="button"
          className="studio-seg-btn"
          aria-pressed={!canvasOpen && (mode === 'edit' || mode === 'select')}
          onClick={() => onModeChange('edit')}
        >
          <SlidersHorizontal className="size-3" />
          <span>{t('perient.studio.mode.edit', 'Edit')}</span>
          {pendingEditCount > 0 ? <span className="studio-count">{pendingEditCount}</span> : null}
        </button>
        <button
          type="button"
          className="studio-seg-btn"
          aria-pressed={!canvasOpen && mode === 'comment'}
          onClick={() => onModeChange('comment')}
        >
          <MessageSquare className="size-3" />
          <span>{t('perient.studio.mode.comment', 'Comment')}</span>
          {openCommentCount > 0 ? <span className="studio-count">{openCommentCount}</span> : null}
        </button>
        <button
          type="button"
          className="studio-seg-btn"
          aria-pressed={!canvasOpen && mode === 'critique'}
          onClick={() => onModeChange('critique')}
        >
          <Sparkles className="size-3" />
          <span>{t('perient.studio.mode.critique', 'Critique')}</span>
        </button>
      </div>

      <Separator orientation="vertical" className="shrink-0" />

      <div
        className="studio-segment"
        role="group"
        aria-label={t('perient.studio.viewport.groupAria', 'Viewport presets')}
      >
        {viewportItems.map((item) => (
          <button
            key={item.id}
            type="button"
            className="studio-seg-btn"
            aria-pressed={viewport === item.id}
            aria-label={item.aria}
            onClick={() => onViewportChange(item.id)}
          >
            {item.icon}
            <span>{item.text}</span>
          </button>
        ))}
      </div>

      {onToggleRulers || onToggleCanvas ? (
        <>
          <Separator orientation="vertical" className="shrink-0" />
          <div
            className="studio-segment"
            role="group"
            aria-label={t('ceruden.studio.toolsAria', 'Canvas tools')}
          >
            {onToggleRulers ? (
              <button
                type="button"
                className="studio-seg-btn"
                aria-pressed={rulersVisible}
                onClick={onToggleRulers}
              >
                <Ruler className="size-3" />
                <span>{t('ceruden.studio.toolbar.rulers', 'Rulers')}</span>
              </button>
            ) : null}
            {onToggleCanvas ? (
              <button
                type="button"
                className="studio-seg-btn"
                aria-pressed={canvasOpen}
                onClick={onToggleCanvas}
              >
                <LayoutGrid className="size-3" />
                <span>{t('perient.design.title', 'Design')}</span>
              </button>
            ) : null}
          </div>
        </>
      ) : null}

      <Separator orientation="vertical" className="shrink-0" />

      <div className="flex shrink-0 items-center gap-0.5">
        <Button
          type="button"
          variant="ghost-muted"
          size="icon-xs"
          disabled={!canUndo}
          aria-label={undoLabel}
          title={undoLabel}
          onClick={onUndo}
        >
          <Undo2 />
        </Button>
        <Button
          type="button"
          variant="ghost-muted"
          size="icon-xs"
          disabled={!canRedo}
          aria-label={redoLabel}
          title={redoLabel}
          onClick={onRedo}
        >
          <Redo2 />
        </Button>
      </div>

      <div className="ml-auto flex shrink-0 items-center gap-1">
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              type="button"
              variant={canCopyForAgent ? 'default' : 'outline'}
              size="xs"
              disabled={!canCopyForAgent || isSending}
              onClick={() => void handlePrimaryAction()}
            >
              {effectiveStatus === 'sent' || effectiveStatus === 'copied' ? (
                <Check />
              ) : canSendDirect ? (
                <Send />
              ) : (
                <Copy />
              )}
              <span>{actionLabel}</span>
            </Button>
          </TooltipTrigger>
          <TooltipContent side="bottom" sideOffset={4}>
            {actionTooltip}
          </TooltipContent>
        </Tooltip>
        <Button
          type="button"
          variant="ghost-muted"
          size="icon-xs"
          aria-label={closeLabel}
          title={closeLabel}
          onClick={onClose}
        >
          <X />
        </Button>
      </div>
    </div>
  )
}
