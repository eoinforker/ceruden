import type React from 'react'
import { useRef, useState } from 'react'
import { DndContext } from '@dnd-kit/core'
import {
  ChevronDown,
  Code2,
  Download,
  Eye,
  MessageSquarePlus,
  Monitor,
  MousePointer2,
  PenTool,
  Share2,
  SlidersHorizontal,
  Smartphone
} from 'lucide-react'
import TabBar from '../../tab-bar/TabBar'
import { BrowserAnnotateToolPalette } from '../../browser-pane/annotate/palette/BrowserAnnotateToolPalette'
import { BrowserAnnotatePaletteNotes } from '../../browser-pane/annotate/palette/browser-annotate-palette-send'
import type { BrowserAnnotateTool } from '../../browser-pane/annotate/palette/use-browser-annotate-tool-switch'
import { StudioCanvasPreview } from './StudioCanvasPreview'
import { StudioInspectorPreview } from './StudioInspectorPreview'
import { getStudioPreviewPalette, type PreviewVariantId } from './studio-preview-palette'

const noop = (): void => {}

/**
 * Ceruden browser pane upgraded with OpenDesign's direct-manipulation UX/UI editor
 * (ManualEditPanel + measurement guides + anchored comment thread, Apache-2.0)
 * alongside Ceruden's real floating BrowserAnnotateToolPalette.
 */
export function StudioDesignPane({ variant }: { variant: PreviewVariantId }): React.JSX.Element {
  const boundsRef = useRef<HTMLDivElement>(null)
  const [tool, setTool] = useState<BrowserAnnotateTool>('annotate')
  const palette = getStudioPreviewPalette(variant)
  const { isDarkSheet, border, panelBg, fieldBg, canvasBg, accentBg, accentFg } = palette

  return (
    <div className="flex min-w-0 flex-[1.34] flex-col bg-background text-foreground">
      {/* Real Ceruden TabBar */}
      <div className="@container/tab-strip flex h-(--workspace-tab-row-height) shrink-0 items-center justify-between border-b border-strip-border bg-tab-bar pr-2">
        <div className="min-w-0 flex-1">
          <DndContext>
            <TabBar
              tabs={[]}
              activeTabId="browser-checkout"
              activeTabType="browser"
              worktreeId="wt-checkout"
              groupId="group-studio"
              tabBarOrder={['browser-checkout', 'file-checkout', 'file-tokens']}
              browserTabs={[
                {
                  id: 'browser-checkout',
                  worktreeId: 'wt-checkout',
                  url: 'http://localhost:5173/checkout',
                  title: 'Acme Checkout',
                  loading: false,
                  faviconUrl: null,
                  canGoBack: true,
                  canGoForward: false,
                  loadError: null,
                  createdAt: 0
                }
              ]}
              editorFiles={[
                {
                  id: 'file-checkout',
                  worktreeId: 'wt-checkout',
                  filePath: '/repo/acme-web/src/components/CheckoutCard.tsx',
                  relativePath: 'CheckoutCard.tsx',
                  language: 'typescript',
                  isDirty: true,
                  mode: 'edit'
                },
                {
                  id: 'file-tokens',
                  worktreeId: 'wt-checkout',
                  filePath: '/repo/design-system/tokens.css',
                  relativePath: 'tokens.css',
                  language: 'css',
                  isDirty: false,
                  mode: 'edit'
                }
              ]}
              expandedPaneByTabId={{}}
              showAgentLaunchItems={false}
              onActivate={noop}
              onClose={noop}
              onCloseOthers={noop}
              onCloseToRight={noop}
              onCloseToLeft={noop}
              onNewTerminalTab={noop}
              onNewBrowserTab={noop}
              onSetCustomTitle={noop}
              onSetTabColor={noop}
              onTogglePaneExpand={noop}
            />
          </DndContext>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          <span
            className="inline-flex h-6 items-center gap-1 rounded-md border px-2 text-3xs font-medium"
            style={{ borderColor: border, backgroundColor: fieldBg }}
          >
            <Share2 className="size-3 opacity-80" />
            Share
          </span>
          <span
            className="inline-flex h-6 items-center gap-1 rounded-md px-2 text-3xs font-medium"
            style={{
              backgroundColor: isDarkSheet ? '#f4f0e6' : '#0a6496',
              color: isDarkSheet ? '#0b0f13' : '#f6f9fc'
            }}
          >
            <Download className="size-3" />
            Export
          </span>
        </div>
      </div>

      {/* OpenDesign-inspired Studio sub-toolbar: Preview/Code, Viewport, Direct Edit & Comments */}
      <div
        className="flex h-9 shrink-0 items-center justify-between gap-2 border-b px-2.5 text-2xs"
        style={{ backgroundColor: panelBg, borderColor: border }}
      >
        <div className="flex items-center gap-1.5">
          <div
            className="inline-flex items-center rounded-lg border p-0.5"
            style={{ backgroundColor: fieldBg, borderColor: border }}
          >
            <span
              className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-3xs font-medium"
              style={{
                backgroundColor: isDarkSheet ? '#1e2830' : '#ffffff',
                boxShadow: isDarkSheet ? 'none' : '0 1px 2px rgb(0 0 0 / 0.08)'
              }}
            >
              <Eye className="size-3" />
              Preview
            </span>
            <span className="inline-flex items-center gap-1 px-2 py-0.5 text-3xs text-muted-foreground">
              <Code2 className="size-3" />
              Code
            </span>
          </div>
          <span
            className="inline-flex h-6 items-center gap-1 rounded-md border px-2 text-3xs text-muted-foreground"
            style={{ borderColor: border, backgroundColor: fieldBg }}
          >
            <Monitor className="size-3" />
            1440
            <ChevronDown className="size-2.5 opacity-70" />
          </span>
          <span
            className="inline-flex h-6 w-6 items-center justify-center rounded-md border text-muted-foreground"
            style={{ borderColor: border }}
            title="390px mobile"
          >
            <Smartphone className="size-3" />
          </span>
        </div>

        <div className="flex items-center gap-1">
          {[
            { icon: MousePointer2, label: 'Select', active: false },
            { icon: SlidersHorizontal, label: 'Edit', active: true },
            { icon: MessageSquarePlus, label: '2', active: false },
            { icon: PenTool, label: 'Draw', active: false }
          ].map((item) => (
            <span
              key={item.label}
              className="inline-flex h-6 items-center gap-1 rounded-md px-1.5 text-3xs font-medium"
              style={
                item.active
                  ? { backgroundColor: accentBg, color: accentFg }
                  : { color: 'var(--muted-foreground)' }
              }
            >
              <item.icon className="size-3" />
              {item.label === 'Edit' || item.label === '2' ? <span>{item.label}</span> : null}
            </span>
          ))}
        </div>
      </div>

      {/* Main split: Live Preview Canvas + Docked OpenDesign ManualEditPanel */}
      <div className="flex min-h-0 flex-1 flex-row overflow-hidden">
        {/* Live Canvas with measurement guides + anchored comment thread */}
        <div
          ref={boundsRef}
          className="relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden"
          style={{
            backgroundColor: canvasBg,
            backgroundImage: isDarkSheet
              ? 'radial-gradient(rgb(167 206 232 / 0.06) 1px, transparent 1px)'
              : 'radial-gradient(rgb(38 32 20 / 0.07) 1px, transparent 1px)',
            backgroundSize: '16px 16px',
            color: isDarkSheet ? '#f4f0e6' : '#0f1519'
          }}
        >
          <StudioCanvasPreview palette={palette} />
          {/* Real Ceruden floating Annotate tool palette */}
          <BrowserAnnotateToolPalette
            boundsRef={boundsRef}
            pageId={null}
            ownerPageId="preview-studio"
            activeTool={tool}
            onSelectTool={setTool}
            onDone={noop}
            canPickElements
            showKeyHints={false}
            drawWaitingForPage={false}
            drawHasActions={false}
            hint=""
            hintIsError={false}
            hintKeepsWhenCompact={false}
            annotateActions={(short, popupSide, tooltipOffset) => (
              <BrowserAnnotatePaletteNotes
                count={2}
                short={short}
                popupSide={popupSide}
                tooltipOffset={tooltipOffset}
                onShowNotes={noop}
                notesOpen={false}
                sendOpen={false}
                onSendOpenChange={noop}
                sendDisabled={false}
                sendMenu={<div className="px-2 py-1 text-xs">Send to agent</div>}
              />
            )}
            grabCopyDone={false}
            grabPicked
            grabCanScreenshot
            onGrabCopy={noop}
            onGrabScreenshot={noop}
            onDrawSlotChange={noop}
            onDrawDensityChange={noop}
            onDrawPopupPlacementChange={noop}
          />
        </div>
        <StudioInspectorPreview palette={palette} />
      </div>
    </div>
  )
}
