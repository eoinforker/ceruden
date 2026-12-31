import type React from 'react'
import { DndContext } from '@dnd-kit/core'
import { Search } from 'lucide-react'
import cerudenLogo from '../../../../../../resources/logo.svg'
import { AppRail } from '../../app-rail/AppRail'
import { ConfirmationDialogProvider } from '../../dismiss/confirmation/confirmation-dialog'
import { SidebarToggleIcon } from '../../icons/SidebarToggleIcon'
import SidebarHeader from '../../sidebar/chrome/SidebarHeader'
import { HostSectionHeader } from '../../sidebar/worktree-list/rows/HostSectionHeader'
import WorktreeCard from '../../sidebar/workspace-card/surface/WorktreeCard'
import TabBar from '../../tab-bar/TabBar'
import { NativeChatMessageList } from '../../native-chat/NativeChatMessageList'
import { NativeChatComposerField } from '../../native-chat/composer/editor/NativeChatComposerField'
import { NativeChatComposerTabStrip } from '../../native-chat/composer/controls/NativeChatComposerTabStrip'
import { ProviderSegment } from '../../status-bar/usage/StatusBarProviderSegment'
import { SidebarBotsSection } from '../../bots/SidebarBotsSection'
import { CerudenMark } from '../CerudenMark'
import { CritiqueScoreStrip, RichMobileCompanionOverlay, StudioDesignPane } from '../StudioPanels'
import { BrowserAnnotatePane } from './BrowserAnnotatePane'
import { ParallelWorkersPane } from './ParallelWorkersPane'
import {
  CHAT_TABS,
  MESSAGES,
  SESSION,
  SESSION_OPTIONS,
  SESSION_SURFACE,
  USAGE_PROVIDERS,
  VARIANT_META
} from './workbench-session'
import {
  HOST_LOCAL,
  ime,
  noop,
  REPO_BY_WORKTREE,
  REPO_WEB,
  worktreeList,
  type VariantId
} from './workbench-workspaces'

export function WorkbenchScene({
  variant,
  showMobile = false,
  studioMode = false
}: {
  variant: VariantId
  showMobile?: boolean
  studioMode?: boolean
}): React.JSX.Element {
  const meta = VARIANT_META[variant]
  const isBaseline = variant.startsWith('baseline')
  const isSplit = variant === 'split'
  const isDarkFrame = variant !== 'baseline-light' && variant !== 'daylight'
  const showBots = !isBaseline
  const headerBadge = studioMode
    ? `${meta.badge} · DESIGN STUDIO`
    : showMobile
      ? `${meta.badge} · DESKTOP + MOBILE`
      : meta.badge
  const headerSubtitle = studioMode
    ? 'Real Ceruden Bots & layout + OpenDesign ManualEditPanel inspector, measurement guides, anchored comments & Critique Theater'
    : meta.subtitle

  return (
    <ConfirmationDialogProvider>
      <div
        data-ceruden-preview={variant}
        data-ceruden-themed={meta.themed ? 'true' : undefined}
        data-ceruden-fullbleed="true"
        data-stage-tone={variant}
        className={meta.isLightStage ? 'ceruden-stage' : 'ceruden-stage dark'}
      >
        <div className="ceruden-stage-label">
          <div className="flex items-center gap-2">
            <span
              className="ceruden-stage-badge"
              style={{
                backgroundColor: meta.isLightStage
                  ? 'rgb(255 255 255 / 0.65)'
                  : 'rgb(20 18 14 / 0.52)',
                border: meta.isLightStage
                  ? '1px solid rgb(24 22 18 / 0.12)'
                  : '1px solid rgb(255 255 255 / 0.14)'
              }}
            >
              {meta.themed ? (
                <span
                  className="size-1.5 rounded-full"
                  style={{ backgroundColor: 'var(--ceruden-live-dot)' }}
                />
              ) : null}
              {headerBadge}
            </span>
            <span className="font-semibold">{meta.title}</span>
          </div>
          <span className="opacity-85">{headerSubtitle}</span>
        </div>

        <div className="relative w-full">
          <div className="ceruden-stage-window">
            <div className="flex min-h-0 flex-1 flex-col bg-worktree-sidebar text-worktree-sidebar-foreground">
              {/* Real Ceruden AppWorkspaceShell [data-shell-card] */}
              <div
                className="app-shell-frame ceruden-shell-root flex min-h-0 flex-1 flex-row overflow-hidden"
                data-shell-card=""
              >
                {/* Left column: macOS titlebar + AppRail + Bots + Worktree sidebar */}
                <div
                  data-app-left-column=""
                  className={`ceruden-transparent-rail flex shrink-0 flex-col${
                    studioMode ? ' w-[258px]' : ' w-[286px]'
                  }`}
                >
                  <div className="flex h-(--app-header-height) shrink-0 items-center justify-between px-3">
                    <div className="flex items-center gap-2.5">
                      <div className="flex items-center gap-1.5">
                        <span className="size-2.5 rounded-full bg-[#ff5f57]" />
                        <span className="size-2.5 rounded-full bg-[#febc2e]" />
                        <span className="size-2.5 rounded-full bg-[#28c840]" />
                      </div>
                      <div className="flex items-center gap-1.5 pl-1">
                        {isBaseline ? (
                          <img
                            src={cerudenLogo}
                            alt=""
                            className="h-3.5 w-auto"
                            style={{ filter: isDarkFrame ? 'none' : 'invert(1)' }}
                          />
                        ) : (
                          <CerudenMark className="size-4 text-worktree-sidebar-foreground" />
                        )}
                        <span className="text-xs font-semibold tracking-tight text-worktree-sidebar-foreground">
                          {isBaseline ? 'Ceruden' : 'Ceruden'}
                        </span>
                      </div>
                    </div>
                    <SidebarToggleIcon side="left" className="size-3.5 text-muted-foreground" />
                  </div>

                  <div className="flex min-h-0 flex-1 flex-row overflow-hidden">
                    <div className="flex min-h-0 shrink-0 flex-col">
                      <AppRail listVisible />
                    </div>
                    <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden px-1 pb-1">
                      <div className="px-1.5 pb-1.5">
                        <div className="flex h-7 items-center gap-1.5 rounded-md border border-worktree-sidebar-border bg-worktree-sidebar-accent/55 px-2 text-2xs text-muted-foreground">
                          <Search className="size-3 shrink-0 opacity-70" />
                          <span className="flex-1 truncate">Search workspaces…</span>
                          <span className="font-mono text-3xs opacity-65">⌘K</span>
                        </div>
                      </div>

                      {showBots ? (
                        <div className="mb-1 shrink-0 border-b border-worktree-sidebar-border/80 pb-1">
                          <SidebarBotsSection onOpenBot={noop} />
                        </div>
                      ) : null}

                      <SidebarHeader collapsible onWorkspaceBoardMenuOpenChange={noop} />

                      <div className="flex min-h-0 flex-1 flex-col gap-0.5 overflow-hidden pt-0.5">
                        <HostSectionHeader row={HOST_LOCAL} onToggle={noop} />
                        {worktreeList.map((worktree) => (
                          <div
                            key={worktree.id}
                            className="relative"
                            data-worktree-id={worktree.id}
                          >
                            <WorktreeCard
                              worktree={worktree}
                              repo={REPO_BY_WORKTREE[worktree.id] ?? REPO_WEB}
                              isActive={worktree.id === 'wt-checkout'}
                              contentIndent={16}
                              flushSurface
                              nativeDragEnabled={false}
                            />
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Real Ceruden floating workspace content card */}
                <div
                  data-workspace-shell-content=""
                  className={`flex min-h-0 min-w-0 flex-1 flex-row overflow-hidden${
                    isSplit ? ' nc-l ceruden-split-sheet' : ''
                  }`}
                >
                  {/* Center pane: Native Chat + Real Composer */}
                  <div
                    className={`flex min-h-0 min-w-0 flex-col bg-background${
                      studioMode ? ' flex-[0.84]' : ' flex-[1.08]'
                    }`}
                  >
                    <div className="@container/tab-strip flex h-(--workspace-tab-row-height) shrink-0 items-center border-b border-strip-border bg-tab-bar">
                      <DndContext>
                        <TabBar
                          tabs={CHAT_TABS}
                          activeTabId="tab-main"
                          activeTabType="terminal"
                          worktreeId="wt-checkout"
                          groupId="group-chat"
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

                    <div
                      data-native-chat-root=""
                      data-native-chat-scheme={
                        isSplit || variant === 'baseline-light' || variant === 'daylight'
                          ? 'light'
                          : 'dark'
                      }
                      className="native-chat-appearance flex min-h-0 flex-1 flex-col bg-chat-pane"
                    >
                      <div className="min-h-0 flex-1 overflow-hidden">
                        <NativeChatMessageList
                          session={
                            studioMode ? { ...SESSION, messages: MESSAGES.slice(0, 3) } : SESSION
                          }
                          isWorking={false}
                          expandSignal={false}
                        />
                      </div>

                      {studioMode ? <CritiqueScoreStrip variant={variant} /> : null}

                      <div className="shrink-0 px-3 pb-3">
                        <div className="ceruden-tucked-tray">
                          <NativeChatComposerTabStrip layout="row">
                            <span className="min-w-0 flex-1 truncate text-2xs font-medium text-foreground">
                              Tasks{' '}
                              <span className="font-normal text-muted-foreground">
                                · 2 workers done · 2 comments pinned
                              </span>
                            </span>
                            <span className="font-mono text-3xs text-muted-foreground">2/3</span>
                          </NativeChatComposerTabStrip>
                        </div>
                        <div data-native-chat-composer-scope={`preview:${variant}`}>
                          <NativeChatComposerField
                            draftScopeKey={`preview:${variant}`}
                            textareaRef={{ current: null }}
                            draft=""
                            disabled={false}
                            hasPty
                            canSend
                            autocomplete={{ mode: 'none' }}
                            mentionFiles={{ files: [], loading: false, failed: false }}
                            activeSuggestion={0}
                            notices={[]}
                            imageAttachments={[]}
                            sendButtonDisabled={false}
                            isWorking={false}
                            hasDraft={false}
                            attachDisabled={false}
                            dictationDisabled={false}
                            isDictating={false}
                            isDictationHoldMode={false}
                            imeEnterGesture={ime}
                            onDraftChange={noop}
                            onTextareaSelect={noop}
                            onKeyDown={noop}
                            onImeSettled={noop}
                            onPaste={noop}
                            pickerListboxId={`picker-${variant}`}
                            onChoosePickerItem={noop}
                            onRetrySkills={noop}
                            onChooseMentionFile={noop}
                            onRemoveImageAttachment={noop}
                            onAttach={noop}
                            onDictationToggle={noop}
                            onDictationHoldStart={noop}
                            onDictationHoldEnd={noop}
                            onSend={noop}
                            sessionOptionsSurface={SESSION_SURFACE}
                            sessionOptionsSnapshot={SESSION_OPTIONS}
                          />
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Crisp split divider */}
                  <div className="w-px shrink-0 bg-strip-border" />

                  {/* Right pane: Studio editor, Parallel workers (for mobile hero), or real Browser + Annotate */}
                  {studioMode ? (
                    <StudioDesignPane variant={variant} />
                  ) : showMobile ? (
                    <ParallelWorkersPane variant={variant} />
                  ) : (
                    <BrowserAnnotatePane variant={variant} />
                  )}
                </div>
              </div>

              {/* Real Ceruden bottom status bar */}
              <div
                data-ceruden-status-bar=""
                className="flex h-7 shrink-0 items-center justify-between px-3 text-2xs text-muted-foreground"
                style={{
                  backgroundColor: meta.themed ? 'transparent' : 'var(--shell-frame)'
                }}
              >
                <div className="flex items-center gap-3.5 overflow-hidden whitespace-nowrap">
                  {USAGE_PROVIDERS.map((provider) => (
                    <ProviderSegment
                      key={provider.provider}
                      p={provider}
                      compact={false}
                      display="used"
                      mode="compact"
                    />
                  ))}
                </div>
                {meta.themed ? (
                  <div className={`flex items-center gap-2${showMobile ? ' mr-[254px]' : ''}`}>
                    <span className="text-3xs">{meta.title.replace('Ceruden ', '')}</span>
                    <div className="ceruden-atmo-dots" aria-hidden="true">
                      <span
                        className="ceruden-atmo-dot"
                        data-active={variant === 'daylight' ? 'true' : undefined}
                        style={{
                          backgroundColor: '#f3efe6',
                          border: '0.5px solid rgb(0 0 0 / 0.25)'
                        }}
                      />
                      <span
                        className="ceruden-atmo-dot"
                        data-active={variant === 'hazel' ? 'true' : undefined}
                        style={{ backgroundColor: '#3a301e' }}
                      />
                      <span
                        className="ceruden-atmo-dot"
                        data-active={variant === 'split' ? 'true' : undefined}
                        style={{
                          background: 'linear-gradient(90deg, #2d2618 50%, #f5f2eb 50%)'
                        }}
                      />
                      <span
                        className="ceruden-atmo-dot"
                        data-active={variant === 'north' ? 'true' : undefined}
                        style={{ backgroundColor: '#1f424d' }}
                      />
                    </div>
                  </div>
                ) : (
                  <span className="text-3xs">v1.4.214</span>
                )}
              </div>
            </div>
          </div>

          {showMobile ? <RichMobileCompanionOverlay variant={variant} /> : null}
        </div>
      </div>
    </ConfirmationDialogProvider>
  )
}
