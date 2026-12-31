import type { AgentRestartManifestEntry, AgentRestartManifestStore } from './agent-restart-manifest'

export type AgentRestartResumePolicy = 'all' | 'ask' | 'never'

export const UNSUPPORTED_AGENT_RESUME_NOTICE = "Couldn't resume this agent automatically"

export type RestartResumeNotificationPayload = {
  title: string
  body: string
}

export type RestoreAgentsAfterRestartResult = {
  policy: AgentRestartResumePolicy
  acrossReboot: boolean
  resumed: number
  needsYou: number
  awaitingConfirmation: number
  notificationSent: boolean
}

function pluralizeAgent(count: number): string {
  return count === 1 ? '1 agent' : `${count} agents`
}

export function formatRestartResumeNotification(counts: {
  resumed: number
  needsYou: number
  awaitingConfirmation: number
}): RestartResumeNotificationPayload | null {
  const { resumed, needsYou, awaitingConfirmation } = counts
  if (awaitingConfirmation > 0) {
    return {
      title: 'Your computer restarted',
      body: `Your computer restarted. ${pluralizeAgent(awaitingConfirmation)} ready to resume.`
    }
  }
  if (resumed === 0 && needsYou === 0) {
    return null
  }
  const parts: string[] = []
  if (resumed > 0) {
    parts.push(`${pluralizeAgent(resumed)} resumed`)
  }
  if (needsYou > 0) {
    parts.push(needsYou === 1 ? '1 needs you' : `${needsYou} need you`)
  }
  return {
    title: 'Your computer restarted',
    body: `Your computer restarted. ${parts.join(', ')}.`
  }
}

export type RestoreAgentsAfterRestartArgs = {
  manifestStore: AgentRestartManifestStore
  policy: AgentRestartResumePolicy
  resumeAgentPane: (entry: AgentRestartManifestEntry) => Promise<boolean>
  reopenShellFallback: (entry: AgentRestartManifestEntry, notice: string) => Promise<void>
  dispatchRestartNotice: (notice: RestartResumeNotificationPayload) => Promise<void> | void
}

/**
 * Restores interrupted agent panes on daemon startup according to `policy`:
 * - `'never'`: marks interrupted entries cleanly stopped without relaunching.
 * - `'ask'` (default): preserves entries for user confirmation and sends a reboot summary push.
 * - `'all'`: resumes resumable agents via their saved resume flags, reopens a shell in the same
 *   cwd with a clear notice when no automatic resume flag exists, and sends a phone summary push.
 */
export async function restoreInterruptedAgentsAfterRestart(
  args: RestoreAgentsAfterRestartArgs
): Promise<RestoreAgentsAfterRestartResult> {
  const snapshot = await args.manifestStore.readInterruptedEntriesForRecovery()
  if (snapshot.entries.length === 0) {
    return {
      policy: args.policy,
      acrossReboot: snapshot.acrossReboot,
      resumed: 0,
      needsYou: 0,
      awaitingConfirmation: 0,
      notificationSent: false
    }
  }

  if (args.policy === 'never') {
    await args.manifestStore.markAllCleanlyStopped()
    return {
      policy: args.policy,
      acrossReboot: snapshot.acrossReboot,
      resumed: 0,
      needsYou: 0,
      awaitingConfirmation: 0,
      notificationSent: false
    }
  }

  if (args.policy === 'ask') {
    const notice = snapshot.acrossReboot
      ? formatRestartResumeNotification({
          resumed: 0,
          needsYou: 0,
          awaitingConfirmation: snapshot.entries.length
        })
      : null
    if (notice) {
      await args.dispatchRestartNotice(notice)
    }
    return {
      policy: args.policy,
      acrossReboot: snapshot.acrossReboot,
      resumed: 0,
      needsYou: 0,
      awaitingConfirmation: snapshot.entries.length,
      notificationSent: notice !== null
    }
  }

  let resumed = 0
  let needsYou = 0
  for (const entry of snapshot.entries) {
    if (entry.resumeArgv && entry.resumeArgv.length > 0) {
      const ok = await args.resumeAgentPane(entry).catch(() => false)
      if (ok) {
        resumed += 1
        await args.manifestStore.markCleanlyStopped(entry.paneKey)
        continue
      }
    }
    await args.reopenShellFallback(entry, UNSUPPORTED_AGENT_RESUME_NOTICE).catch(() => undefined)
    needsYou += 1
    await args.manifestStore.markCleanlyStopped(entry.paneKey)
  }

  const notice = formatRestartResumeNotification({
    resumed,
    needsYou,
    awaitingConfirmation: 0
  })
  if (notice) {
    await args.dispatchRestartNotice(notice)
  }
  return {
    policy: args.policy,
    acrossReboot: snapshot.acrossReboot,
    resumed,
    needsYou,
    awaitingConfirmation: 0,
    notificationSent: notice !== null
  }
}
