import { formatAgentTypeLabel } from '../../../../shared/agent-status/presentation/agent-type-label'
import type { Tab, TabGroup } from '../../../../shared/workspace-layout/tab-groups/tab-types'
import { translate } from '@/i18n/i18n'
import { sendMessageToAgent } from '@/lib/agent-session/messaging/agent-message-send'
import {
  deriveNotesSendAgentTargets,
  type NotesSendAgentTarget
} from '@/lib/agent-session/messaging/notes-send-agent-targets'
import { activeAgentNotesSendFailureMessage } from '@/lib/agent-session/messaging/terminal/active-agent-note-send-result'
import { getStructuredChatTabNames } from '@/runtime/native-chat/naming/structured-chat-name-observation'
import { appStoreActions } from '@/store/actions'
import { useAppStore } from '@/store/index'
import type { useBrowserPageAnnotationSend } from '../browser-pane/annotate/delivery/use-browser-page-annotation-send'
import { appendStudioScreenshotSection } from './studio-critique-prompt'
import { captureAndSaveStudioScreenshot, copyStudioText } from './studio-screenshot'

export type StudioAnnotationSender = Pick<
  ReturnType<typeof useBrowserPageAnnotationSend>,
  'activeGroupId'
>

export type StudioDeliveryOutcome =
  | { kind: 'sent'; targetLabel: string; withScreenshot: boolean }
  | { kind: 'copied'; reason: 'no-sender' | 'no-target' }
  | { kind: 'unconfirmed'; message: string }
  | { kind: 'failed'; message: string }
  | { kind: 'empty' }

export type StudioTargetSelectionContext = {
  activeGroupId?: string | null
  groups?: readonly Pick<TabGroup, 'id' | 'activeTabId' | 'recentTabIds'>[]
  unifiedTabs?: readonly Pick<Tab, 'id' | 'entityId' | 'contentType'>[]
  focusedTabId?: string | null
  worktreeActiveTabId?: string | null
}

function matchesUnifiedTab(
  target: NotesSendAgentTarget,
  tab: Pick<Tab, 'id' | 'entityId' | 'contentType'> | undefined,
  rawTabId: string
): boolean {
  if (target.messageTarget.kind === 'structured-session') {
    return (
      target.tabId === rawTabId ||
      (tab?.contentType === 'agent-session' &&
        (tab.id === target.tabId || tab.entityId === target.messageTarget.sessionId))
    )
  }
  return (
    target.tabId === rawTabId || (tab?.contentType === 'terminal' && tab.entityId === target.tabId)
  )
}

function findTargetForTabId(
  eligible: readonly NotesSendAgentTarget[],
  tabsById: ReadonlyMap<string, Pick<Tab, 'id' | 'entityId' | 'contentType'>>,
  tabId: string | null | undefined
): NotesSendAgentTarget | null {
  if (!tabId) {
    return null
  }
  const tab = tabsById.get(tabId)
  return eligible.find((target) => matchesUnifiedTab(target, tab, tabId)) ?? null
}

/** Pick the most relevant eligible agent target for a worktree's browser pane. */
export function pickPreferredStudioAgentTarget(
  targets: readonly NotesSendAgentTarget[],
  context: StudioTargetSelectionContext = {}
): NotesSendAgentTarget | null {
  const eligible = targets.filter((target) => target.status === 'eligible')
  if (eligible.length === 0) {
    return null
  }
  const tabsById = new Map((context.unifiedTabs ?? []).map((tab) => [tab.id, tab]))
  const groups = context.groups ?? []
  const activeGroup = context.activeGroupId
    ? groups.find((group) => group.id === context.activeGroupId)
    : undefined

  const activeGroupHit = findTargetForTabId(eligible, tabsById, activeGroup?.activeTabId)
  if (activeGroupHit) {
    return activeGroupHit
  }

  // Sibling split groups are often the chat/terminal sitting right beside the browser pane.
  const siblingHits = groups
    .filter((group) => group !== activeGroup)
    .map((group) => findTargetForTabId(eligible, tabsById, group.activeTabId))
    .filter((target): target is NotesSendAgentTarget => target !== null)
  const siblingChat = siblingHits.find((t) => t.messageTarget.kind === 'structured-session')
  if (siblingChat) {
    return siblingChat
  }
  if (siblingHits[0]) {
    return siblingHits[0]
  }

  const focusedHit =
    findTargetForTabId(eligible, tabsById, context.focusedTabId) ??
    findTargetForTabId(eligible, tabsById, context.worktreeActiveTabId)
  if (focusedHit) {
    return focusedHit
  }

  for (const group of groups) {
    const recent = group.recentTabIds ?? []
    for (let i = recent.length - 1; i >= 0; i -= 1) {
      const hit = findTargetForTabId(eligible, tabsById, recent[i])
      if (hit) {
        return hit
      }
    }
  }

  return eligible.find((t) => t.messageTarget.kind === 'structured-session') ?? eligible[0] ?? null
}

export function formatStudioAgentTargetLabel(target: NotesSendAgentTarget): string {
  const title = target.tabTitle.trim()
  if (title) {
    return title
  }
  return formatAgentTypeLabel(target.agentType) || 'Agent'
}

export function resolveStudioAgentTarget(
  worktreeId: string,
  activeGroupId?: string | null
): NotesSendAgentTarget | null {
  if (!worktreeId) {
    return null
  }
  const state = useAppStore.getState()
  const targets = deriveNotesSendAgentTargets(state, worktreeId, getStructuredChatTabNames())
  return pickPreferredStudioAgentTarget(targets, {
    activeGroupId,
    groups: state.groupsByWorktree[worktreeId],
    unifiedTabs: state.unifiedTabsByWorktree[worktreeId],
    focusedTabId: state.activeWorktreeId === worktreeId ? state.activeTabId : null,
    worktreeActiveTabId: state.activeTabIdByWorktree[worktreeId]
  })
}

export type StudioDeliveryDeps = {
  resolveTarget: typeof resolveStudioAgentTarget
  captureScreenshot: typeof captureAndSaveStudioScreenshot
  sendToAgent: typeof sendMessageToAgent
  copyText: typeof copyStudioText
  recordSent: () => void
}

const DEFAULT_DELIVERY_DEPS: StudioDeliveryDeps = {
  resolveTarget: resolveStudioAgentTarget,
  captureScreenshot: captureAndSaveStudioScreenshot,
  sendToAgent: sendMessageToAgent,
  copyText: copyStudioText,
  recordSent: () => appStoreActions.recordFeatureInteraction('browser-annotations-sent-to-agent')
}

async function copyFallback(
  text: string,
  reason: 'no-sender' | 'no-target',
  copyText: (value: string) => Promise<boolean>
): Promise<StudioDeliveryOutcome> {
  const copied = await copyText(text)
  return copied
    ? { kind: 'copied', reason }
    : {
        kind: 'failed',
        message: translate('perient.studio.action.copyFailed', 'Could not copy to clipboard.')
      }
}

/** Send a Studio prompt (with best-effort screenshot) to the active agent, or fall back to clipboard copy. */
export async function deliverStudioPrompt({
  worktreeId,
  annotationSend,
  webview,
  prompt,
  screenshotPath: givenScreenshot,
  screenshotFileName = 'ceruden-studio-screenshot.png',
  deps = DEFAULT_DELIVERY_DEPS
}: {
  worktreeId?: string | null
  annotationSend?: StudioAnnotationSender | null
  webview: Electron.WebviewTag | null
  prompt: string
  /** Already saved; the open page is captured when absent. */
  screenshotPath?: string | null
  screenshotFileName?: string
  deps?: StudioDeliveryDeps
}): Promise<StudioDeliveryOutcome> {
  const trimmed = prompt.trim()
  if (!trimmed) {
    return { kind: 'empty' }
  }
  if (!annotationSend || !worktreeId) {
    return copyFallback(trimmed, 'no-sender', deps.copyText)
  }
  const target = deps.resolveTarget(worktreeId, annotationSend.activeGroupId)
  if (!target) {
    return copyFallback(trimmed, 'no-target', deps.copyText)
  }
  const screenshotPath =
    givenScreenshot === undefined
      ? await deps.captureScreenshot({ webview, worktreeId, fileName: screenshotFileName })
      : givenScreenshot
  const finalPrompt = appendStudioScreenshotSection(trimmed, screenshotPath)
  let result: Awaited<ReturnType<typeof sendMessageToAgent>>
  try {
    result = await deps.sendToAgent({
      worktreeId,
      target: target.messageTarget,
      prompt: finalPrompt
    })
  } catch {
    return {
      kind: 'failed',
      message: activeAgentNotesSendFailureMessage('status-unavailable', {
        explicitTarget: true,
        code: 'runtime-unverifiable'
      })
    }
  }
  if (result.status === 'sent') {
    deps.recordSent()
    return {
      kind: 'sent',
      targetLabel: formatStudioAgentTargetLabel(target),
      withScreenshot: Boolean(screenshotPath)
    }
  }
  if (result.status === 'no-active-terminal' || result.status === 'no-agent') {
    return copyFallback(trimmed, 'no-target', deps.copyText)
  }
  if (result.status === 'unconfirmed') {
    return {
      kind: 'unconfirmed',
      message: activeAgentNotesSendFailureMessage(result.status, {
        explicitTarget: true,
        code: result.code
      })
    }
  }
  return {
    kind: 'failed',
    message: activeAgentNotesSendFailureMessage(result.status, {
      explicitTarget: true,
      code: result.code
    })
  }
}
