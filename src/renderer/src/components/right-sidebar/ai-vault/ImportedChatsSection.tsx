import { useEffect, useRef, useState } from 'react'
import { ChevronDown, ChevronRight, FileText, MessageSquarePlus, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { isWebClientLocation } from '@/app-shell/platform/web-client-location'
import { AgentSessionContinuationDialog } from '@/components/agent-session-continuation/AgentSessionContinuationDialog'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'
import { getAiVaultResumeWorkspaceWslDistro } from '@/lib/agent-session/resume/history/ai-vault-resume-shell'
import {
  getAiVaultResumeWorkspaceExecutionHostId,
  getAiVaultResumeWorkspaceTargetStatus
} from '@/lib/agent-session/resume/history/ai-vault-resume-target'
import { CLIENT_PLATFORM } from '@/lib/workspace/creation/new-workspace'
import { appStoreActions } from '@/store/actions'
import { useAppStore } from '@/store/index'
import { runWithCleanup } from '@/lib/run-with-cleanup'
import type { AgentSessionContinuationRequest } from '../../../../../shared/agent-session/conversation-context/agent-session-continuation'
import { canResumeAiVaultSessionOnTarget } from '../../../../../shared/ai-vault/resume/ai-vault-resume-target'
import { LOCAL_EXECUTION_HOST_ID } from '../../../../../shared/execution-host/execution-host'
import { formatIsoTimestamp } from '../../../../../shared/imported-chats/transcript-format'
import type { ImportedChatSummary } from '../../../../../shared/imported-chats/types'
import { IMPORTED_CHATS_CHANGED_EVENT } from './ImportChatsDialog'
import { SessionTime } from './session-list/ai-vault-session-time'

export type ImportedChatsSectionProps = {
  query: string
  revision?: number
  activeWorktreeId: string | null
  activeWorktreePath: string | null
  onSessionOpened?: () => void
  initialChats?: readonly ImportedChatSummary[]
}

function isLocalNativeWorkspace(activeWorktreeId: string, transcriptPath: string): boolean {
  const state = useAppStore.getState()
  const targetStatus = getAiVaultResumeWorkspaceTargetStatus(state, activeWorktreeId)
  const targetExecutionHostId = getAiVaultResumeWorkspaceExecutionHostId(state, activeWorktreeId)
  const targetWslDistro = getAiVaultResumeWorkspaceWslDistro(state, activeWorktreeId)
  const isNativeWsl = CLIENT_PLATFORM === 'win32' ? targetWslDistro === null : !targetWslDistro
  return (
    targetStatus === 'local' &&
    isNativeWsl &&
    canResumeAiVaultSessionOnTarget({
      sessionFilePath: transcriptPath,
      sessionExecutionHostId: LOCAL_EXECUTION_HOST_ID,
      targetStatus,
      targetExecutionHostId,
      targetWslDistro
    })
  )
}

export function ImportedChatsSection({
  query,
  revision = 0,
  activeWorktreeId,
  activeWorktreePath,
  onSessionOpened,
  initialChats
}: ImportedChatsSectionProps): React.JSX.Element | null {
  const t = useTranslate()
  const isWebClient = isWebClientLocation()
  const [chats, setChats] = useState<ImportedChatSummary[]>(() =>
    initialChats ? [...initialChats] : []
  )
  const [expanded, setExpanded] = useState(true)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [deletingIds, setDeletingIds] = useState<ReadonlySet<string>>(() => new Set())
  const [externalRevision, setExternalRevision] = useState(0)
  const [continuationRequest, setContinuationRequest] =
    useState<AgentSessionContinuationRequest | null>(null)
  const [continuationOpen, setContinuationOpen] = useState(false)
  const requestAttempt = useRef(0)
  const listAttempt = useRef(0)

  useEffect(() => {
    if (isWebClient) {
      return
    }
    const handleChanged = (event: Event): void => {
      const detail = event instanceof CustomEvent ? event.detail : null
      if (!detail || detail.expand !== false) {
        setExpanded(true)
      }
      setExternalRevision((count) => count + 1)
    }
    window.addEventListener(IMPORTED_CHATS_CHANGED_EVENT, handleChanged)
    const unsubscribeFocus =
      initialChats === undefined
        ? window.api?.aiVault?.onWindowFocused?.(() => {
            if (document.visibilityState === 'visible') {
              setExternalRevision((count) => count + 1)
            }
          })
        : undefined
    return () => {
      window.removeEventListener(IMPORTED_CHATS_CHANGED_EVENT, handleChanged)
      unsubscribeFocus?.()
    }
  }, [initialChats, isWebClient])

  useEffect(() => {
    if (initialChats !== undefined || isWebClient) {
      return
    }
    const list = window.api?.aiVault?.listImportedChats
    if (!list) {
      return
    }
    let cancelled = false
    const attempt = ++listAttempt.current
    void list({ query })
      .then((items) => {
        if (!cancelled && listAttempt.current === attempt) {
          setChats(items)
        }
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [externalRevision, initialChats, isWebClient, query, revision])

  async function handleContinue(chat: ImportedChatSummary): Promise<void> {
    if (!activeWorktreeId || !activeWorktreePath) {
      toast.error(
        t('perient.import.openWorkspaceFirst', 'Open a workspace before continuing a chat.')
      )
      return
    }
    const read = window.api?.aiVault?.readImportedChat
    if (!read) {
      toast.error(t('perient.import.readError', 'Could not read imported chat transcript.'))
      return
    }
    const attempt = ++requestAttempt.current
    setBusyId(chat.id)
    setContinuationRequest(null)
    setContinuationOpen(true)
    await runWithCleanup(
      async () => {
        try {
          const detail = await read({ id: chat.id })
          if (requestAttempt.current !== attempt) {
            return
          }
          if (!detail) {
            setContinuationOpen(false)
            toast.error(t('perient.import.readError', 'Could not read imported chat transcript.'))
            return
          }
          const transcriptReachable = isLocalNativeWorkspace(
            activeWorktreeId,
            detail.summary.transcriptPath
          )
          if (!transcriptReachable) {
            if (!detail.capturedText.trim()) {
              setContinuationOpen(false)
              toast.error(t('perient.import.readError', 'Could not read imported chat transcript.'))
              return
            }
            toast.info(
              t(
                'perient.import.remoteTranscriptOmitted',
                'This workspace runs on another host, so only the inline excerpt is shared (the local transcript file cannot be read remotely).'
              )
            )
          }
          setContinuationRequest({
            source: {
              sourceAgent: null,
              sourceKind: 'chat',
              sourceLabel: chat.sourceLabel,
              sourceTitle: chat.title,
              transcriptPath: transcriptReachable ? detail.summary.transcriptPath : null,
              transcriptTruncated: !transcriptReachable
                ? detail.capturedText.startsWith('[earlier messages omitted]\n\n')
                : undefined,
              capturedText: detail.capturedText,
              lastPrompt: chat.lastPrompt,
              lastAssistantMessage: chat.lastAssistantMessage
            },
            worktreeId: activeWorktreeId,
            workspacePath: activeWorktreePath,
            initialCwd: activeWorktreePath,
            launchSource: 'sidebar'
          })
        } catch {
          if (requestAttempt.current === attempt) {
            setContinuationOpen(false)
            toast.error(t('perient.import.readError', 'Could not read imported chat transcript.'))
          }
        }
      },
      () => {
        if (requestAttempt.current === attempt) {
          setBusyId(null)
        }
      }
    )
  }

  function handleOpenMarkdown(chat: ImportedChatSummary): void {
    if (!activeWorktreeId) {
      toast.error(
        t('perient.import.openWorkspaceToView', 'Open a workspace before viewing a transcript.')
      )
      return
    }
    const targetGroupId = useAppStore.getState().activeGroupIdByWorktree?.[activeWorktreeId]
    appStoreActions.openFile(
      {
        filePath: chat.transcriptPath,
        relativePath: chat.transcriptPath,
        worktreeId: activeWorktreeId,
        runtimeEnvironmentId: null,
        language: 'markdown',
        mode: 'edit',
        readOnly: true
      },
      {
        preview: false,
        forceContentReload: true,
        suppressActiveRuntimeFallback: true,
        targetGroupId
      }
    )
    onSessionOpened?.()
  }

  async function handleDelete(chat: ImportedChatSummary): Promise<void> {
    const remove = window.api?.aiVault?.deleteImportedChat
    if (!remove) {
      return
    }
    setDeletingIds((prev) => new Set(prev).add(chat.id))
    await runWithCleanup(
      async () => {
        try {
          const outcome = await remove({ id: chat.id })
          if (!outcome.deleted) {
            toast.error(t('perient.import.deleteError', 'Could not delete imported chat.'))
            return
          }
          setChats((current) => current.filter((item) => item.id !== chat.id))
          window.dispatchEvent(
            new CustomEvent(IMPORTED_CHATS_CHANGED_EVENT, { detail: { expand: false } })
          )
        } catch {
          toast.error(t('perient.import.deleteError', 'Could not delete imported chat.'))
        }
      },
      () => {
        setDeletingIds((prev) => {
          const next = new Set(prev)
          next.delete(chat.id)
          return next
        })
      }
    )
  }

  const showDialog = continuationOpen || continuationRequest !== null
  if (isWebClient || (chats.length === 0 && !showDialog)) {
    return null
  }

  return (
    <>
      {chats.length > 0 ? (
        <section
          aria-label={t('perient.import.sectionLabel', 'Imported chats')}
          className="shrink-0 border-t border-sidebar-border bg-sidebar"
        >
          <button
            type="button"
            aria-expanded={expanded}
            onClick={() => setExpanded((value) => !value)}
            className="flex w-full items-center gap-1.5 px-2.5 py-1.5 text-left text-xs font-medium text-muted-foreground outline-none hover:bg-accent/50 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
          >
            {expanded ? (
              <ChevronDown className="size-3.5 shrink-0" />
            ) : (
              <ChevronRight className="size-3.5 shrink-0" />
            )}
            <span className="truncate">{t('perient.import.sectionTitle', 'Imported chats')}</span>
            <Badge variant="compactSubtle">{chats.length}</Badge>
          </button>

          {expanded ? (
            <ul className="scrollbar-sleek max-h-56 divide-y divide-sidebar-border/60 overflow-y-auto border-t border-sidebar-border/60">
              {chats.map((chat) => {
                const isBusy = busyId === chat.id || deletingIds.has(chat.id)
                const turnLabel =
                  chat.turnCount === 1
                    ? t('perient.import.turnCountOne', '1 turn')
                    : t('perient.import.turnCountMany', '{{count}} turns', {
                        count: chat.turnCount
                      })
                return (
                  <li
                    key={chat.id}
                    className="group flex items-start gap-2 px-2.5 py-2 hover:bg-accent/40"
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div
                        className="truncate text-xs font-medium text-foreground"
                        title={chat.title}
                      >
                        {chat.title}
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
                        <Badge variant="compactMuted">{chat.sourceLabel}</Badge>
                        <span>{turnLabel}</span>
                        <SessionTime value={formatIsoTimestamp(chat.updatedAt)} />
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-0.5">
                      <Button
                        type="button"
                        variant="ghost-muted"
                        size="icon-xs"
                        disabled={isBusy}
                        title={t('perient.import.continueAction', 'Continue in new chat')}
                        aria-label={t(
                          'perient.import.continueChatAriaLabel',
                          'Continue {{title}} in new chat',
                          { title: chat.title }
                        )}
                        onClick={() => void handleContinue(chat)}
                      >
                        <MessageSquarePlus className="size-3.5" />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost-muted"
                        size="icon-xs"
                        disabled={isBusy}
                        title={t('perient.import.openTranscriptAction', 'Open transcript')}
                        aria-label={t(
                          'perient.import.openTranscriptAriaLabel',
                          'Open transcript for {{title}}',
                          { title: chat.title }
                        )}
                        onClick={() => handleOpenMarkdown(chat)}
                      >
                        <FileText className="size-3.5" />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost-muted-destructive"
                        size="icon-xs"
                        disabled={isBusy}
                        title={t('perient.import.deleteAction', 'Delete imported chat')}
                        aria-label={t(
                          'perient.import.deleteChatAriaLabel',
                          'Delete imported chat {{title}}',
                          { title: chat.title }
                        )}
                        onClick={() => void handleDelete(chat)}
                      >
                        <Trash2 className="size-3.5" />
                      </Button>
                    </div>
                  </li>
                )
              })}
            </ul>
          ) : null}
        </section>
      ) : null}

      {showDialog ? (
        <AgentSessionContinuationDialog
          open
          request={continuationRequest}
          onOpenChange={(nextOpen) => {
            if (!nextOpen) {
              requestAttempt.current++
              setBusyId(null)
              setContinuationOpen(false)
              setContinuationRequest(null)
            }
          }}
          onStarted={onSessionOpened}
        />
      ) : null}
    </>
  )
}
