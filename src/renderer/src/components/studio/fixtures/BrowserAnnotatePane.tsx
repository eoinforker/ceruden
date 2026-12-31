import type React from 'react'
import { useRef, useState } from 'react'
import { DndContext } from '@dnd-kit/core'
import { Columns2 } from 'lucide-react'
import TabBar from '../../tab-bar/TabBar'
import { BrowserChromeToolbar } from '../../browser-pane/assemble-chrome/toolbar/browser-chrome-toolbar'
import BrowserAddressBar from '../../browser-pane/assemble-chrome/address-bar/BrowserAddressBar'
import { BrowserAnnotateToolPalette } from '../../browser-pane/annotate/palette/BrowserAnnotateToolPalette'
import { BrowserAnnotatePaletteNotes } from '../../browser-pane/annotate/palette/browser-annotate-palette-send'
import type { BrowserAnnotateTool } from '../../browser-pane/annotate/palette/use-browser-annotate-tool-switch'
import { noop, type VariantId } from './workbench-workspaces'

export function BrowserAnnotatePane({ variant }: { variant: VariantId }): React.JSX.Element {
  const boundsRef = useRef<HTMLDivElement>(null)
  const addressRef = useRef<HTMLInputElement>(null)
  const [tool, setTool] = useState<BrowserAnnotateTool>('annotate')
  const isBaseline = variant.startsWith('baseline')
  const isDarkSheet = variant === 'baseline-dark' || variant === 'hazel' || variant === 'north'

  return (
    <div className="flex min-w-0 flex-1 flex-col bg-background">
      <div className="@container/tab-strip flex h-(--workspace-tab-row-height) shrink-0 items-center justify-between border-b border-strip-border bg-tab-bar pr-2">
        <div className="min-w-0 flex-1">
          <DndContext>
            <TabBar
              tabs={[]}
              activeTabId="browser-checkout"
              activeTabType="browser"
              worktreeId="wt-checkout"
              groupId="group-browser"
              tabBarOrder={['browser-checkout', 'file-checkout']}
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
        <Columns2 className="size-3.5 shrink-0 text-muted-foreground" />
      </div>

      <div className="ceruden-split-toolbar shrink-0 border-b border-strip-border bg-background">
        <BrowserChromeToolbar
          controls={{
            canGoBack: true,
            canGoForward: false,
            goBack: noop,
            goForward: noop,
            reload: noop,
            navigate: noop
          }}
          addressSlot={
            <BrowserAddressBar
              pageId="preview-checkout"
              value="http://localhost:5173/checkout"
              inputRef={addressRef}
              onChange={noop}
              onSubmit={noop}
              onNavigate={noop}
            />
          }
          elementTools={{
            activeIntent: 'annotate',
            onStartIntent: noop,
            disabled: false,
            grabShortcutLabel: '⌘C',
            annotateShortcutLabel: '⇧⌘C',
            annotationCount: 3
          }}
          markup={{ active: false, disabled: false, onToggle: noop, canShowDiscoveryHint: false }}
          notes={{ onCopyAll: noop, onClear: noop }}
          overflowMenu={() => null}
        />
      </div>

      {/* Simulated live target web app inside Ceruden's browser pane */}
      <div
        ref={boundsRef}
        className="relative flex min-h-0 flex-1 flex-col overflow-hidden"
        style={{
          backgroundColor:
            variant === 'hazel'
              ? '#17140e'
              : variant === 'north'
                ? '#0c171b'
                : isDarkSheet
                  ? '#141517'
                  : '#f7f7f5',
          color: variant === 'hazel' ? '#f4f0e6' : isDarkSheet ? '#f2f2f0' : '#0f1519'
        }}
      >
        <div
          className="flex h-10 shrink-0 items-center justify-between border-b px-5 text-xs"
          style={{
            borderColor:
              variant === 'hazel'
                ? 'rgb(167 206 232 / 0.08)'
                : isDarkSheet
                  ? 'rgb(255 255 255 / 0.08)'
                  : 'rgb(0 0 0 / 0.07)',
            backgroundColor:
              variant === 'hazel'
                ? '#1c1810'
                : variant === 'north'
                  ? '#101f25'
                  : isDarkSheet
                    ? '#18191b'
                    : '#ffffff'
          }}
        >
          <span className="font-semibold tracking-tight">Acme</span>
          <div className="flex items-center gap-4 opacity-65">
            <span>Catalog</span>
            <span className="font-medium opacity-100">Checkout</span>
            <span>Help</span>
          </div>
        </div>

        <div className="flex flex-1 flex-col justify-center px-7 pb-16">
          <div
            className="rounded-xl border p-5"
            style={{
              backgroundColor:
                variant === 'hazel'
                  ? '#201c14'
                  : variant === 'north'
                    ? '#122228'
                    : isDarkSheet
                      ? '#1c1d20'
                      : '#ffffff',
              borderColor:
                variant === 'hazel'
                  ? 'rgb(167 206 232 / 0.1)'
                  : isDarkSheet
                    ? 'rgb(255 255 255 / 0.08)'
                    : 'rgb(0 0 0 / 0.08)',
              boxShadow: isDarkSheet
                ? '0 10px 28px -12px rgb(0 0 0 / 0.5)'
                : '0 6px 20px -10px rgb(0 0 0 / 0.08)'
            }}
          >
            <div className="text-3xs font-medium tracking-[0.08em] uppercase opacity-75">
              Acme Checkout
            </div>
            <div className="mt-1 text-lg font-semibold tracking-tight">Shipping address</div>

            <div className="mt-4 grid grid-cols-2 gap-2.5">
              <div>
                <div className="mb-1 text-2xs opacity-75">City</div>
                <div
                  className="rounded-md border px-2.5 py-1.5 text-xs"
                  style={{
                    borderColor: isDarkSheet ? 'rgb(255 255 255 / 0.12)' : 'rgb(0 0 0 / 0.12)'
                  }}
                >
                  Berlin
                </div>
              </div>
              <div>
                <div className="mb-1 text-2xs opacity-75">Postal code</div>
                <div
                  className="rounded-md border px-2.5 py-1.5 text-xs"
                  style={{
                    borderColor: isDarkSheet ? 'rgb(255 255 255 / 0.12)' : 'rgb(0 0 0 / 0.12)'
                  }}
                >
                  10115
                </div>
              </div>
            </div>

            <div
              className="mt-3 flex items-center justify-between rounded-md border px-2.5 py-1.5 text-2xs"
              style={{
                borderColor: isDarkSheet ? 'rgb(255 255 255 / 0.08)' : 'rgb(0 0 0 / 0.07)',
                backgroundColor: isDarkSheet ? 'rgb(255 255 255 / 0.03)' : 'rgb(0 0 0 / 0.025)'
              }}
            >
              <span className="opacity-70">Promo EU20 (after 19% VAT)</span>
              <span className="font-mono font-medium">−€24.00</span>
            </div>

            {/* Active Design-Mode element pick highlight using Ceruden's real accent tokens */}
            <div className="relative mt-7">
              <div
                className="rounded-lg border-2 border-theme-accent-fill bg-theme-accent-fill/12 p-1"
                style={{
                  borderColor:
                    variant === 'hazel' ? '#67c6ff' : variant === 'north' ? '#99daee' : undefined
                }}
              >
                <span
                  className="absolute -top-5 left-0 inline-flex items-center gap-1 rounded-full bg-theme-accent-fill px-1.5 py-0.5 text-3xs font-semibold text-theme-accent-foreground shadow-xs"
                  style={{
                    border:
                      variant === 'hazel'
                        ? '1px solid rgb(176 255 79 / 0.4)'
                        : variant === 'north'
                          ? '1px solid rgb(153 218 238 / 0.4)'
                          : undefined
                  }}
                >
                  <span>1</span>
                  <span className="font-mono font-normal opacity-90">button · 296×38</span>
                </span>
                <div
                  className="flex h-9.5 items-center justify-center rounded-md text-xs font-medium"
                  style={{
                    backgroundColor: isBaseline
                      ? isDarkSheet
                        ? '#f0f0f0'
                        : '#111111'
                      : variant === 'hazel'
                        ? '#0a6496'
                        : variant === 'north'
                          ? '#15404d'
                          : '#0a6496',
                    color: isBaseline
                      ? isDarkSheet
                        ? '#111111'
                        : '#ffffff'
                      : variant === 'hazel'
                        ? '#67c6ff'
                        : variant === 'north'
                          ? '#e0f1fb'
                          : '#f6f9fc'
                  }}
                >
                  Continue to payment
                </div>
              </div>
              <div
                className="mt-2 inline-flex items-center gap-1.5 rounded-md border px-2 py-1 text-2xs"
                style={{
                  backgroundColor: isDarkSheet ? '#222327' : '#ffffff',
                  borderColor: isDarkSheet ? 'rgb(255 255 255 / 0.12)' : 'rgb(0 0 0 / 0.1)'
                }}
              >
                <span className="opacity-75">Note 1:</span>
                <span>Use full-width pill &amp; add subtle lock icon</span>
              </div>
            </div>
          </div>
        </div>

        {/* Real Ceruden floating Annotate tool palette */}
        <BrowserAnnotateToolPalette
          boundsRef={boundsRef}
          pageId={null}
          ownerPageId="preview-checkout"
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
              count={3}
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
    </div>
  )
}
