import { setTimeout as delay } from 'node:timers/promises'
import type { PermissionMode } from '@anthropic-ai/claude-agent-sdk'
import { waitForPromiseWithSignal } from '../../../../shared/concurrency/abort-signal-reason'
import type { ClaudeSession } from '../claude-structured-session-state'

const CLAUDE_STARTUP_SETTINGS_WAIT_MS = 5_000

type PickSession = Pick<ClaudeSession, 'launchIntent' | 'permissionPick' | 'liveFullAccess'>

/**
 * The one owner of a chat's live permission picks. Each pick gets the next number and becomes the
 * mode every later write sends; auto-approval follows it at once (Claude's wire-order reports still
 * decide where Full access applies). A write made for a pick records Claude's answer only while
 * that pick is still the latest: a newer pick's write goes out behind it and records its own.
 */
export function pickClaudePermissionMode(session: PickSession, mode: PermissionMode): number {
  session.launchIntent = { ...session.launchIntent, permissionMode: mode }
  session.permissionPick = (session.permissionPick ?? 0) + 1
  session.liveFullAccess?.picked(mode === 'bypassPermissions')
  return session.permissionPick
}

/** True while no pick has been made since this was called. */
export function claudePermissionPickHolds(
  session: Pick<ClaudeSession, 'permissionPick'>
): () => boolean {
  const pick = session.permissionPick
  return () => session.permissionPick === pick
}

/** Records a write's answer for the pick it was made for; a newer pick's write records its own. */
export function recordClaudeBuildMode(
  session: Pick<ClaudeSession, 'appliedInputOptions'>,
  holds: () => boolean,
  mode: PermissionMode | null
): void {
  if (!holds()) {
    return
  }
  if (mode === null) {
    session.appliedInputOptions.delete('buildPermissionMode')
  } else {
    session.appliedInputOptions.set('buildPermissionMode', mode)
  }
}

/** A pick saved while a kept agent reattaches goes to Claude at ready (a numbered pick then);
 *  auto-approval follows it now, ahead of the requests the reattach releases. */
export function claudePermissionPickedWhileStarting(
  session: Pick<ClaudeSession, 'liveFullAccess'>,
  fullAccess: boolean
): void {
  session.liveFullAccess?.picked(fullAccess)
}

/** True when Claude is already proven to be running in `target` so a build-mode send can skip a redundant set_permission_mode RPC. */
export function claudeAlreadyInBuildPermissionMode(
  session: Pick<
    ClaudeSession,
    | 'appliedInputOptions'
    | 'launchIntent'
    | 'bypassDisabled'
    | 'permissionPick'
    | 'keptModeOwed'
    | 'firstRootInit'
  >,
  target: PermissionMode,
  leavingPlan: boolean,
  refused: boolean,
  owesFallback: boolean
): boolean {
  if (leavingPlan || owesFallback || session.keptModeOwed) {
    return false
  }
  const recorded = session.appliedInputOptions.get('buildPermissionMode')
  if (recorded === target) {
    return true
  }
  return (
    recorded === undefined &&
    session.permissionPick === undefined &&
    !session.appliedInputOptions.has('interactionMode') &&
    !refused &&
    session.launchIntent?.permissionMode === target &&
    (target !== 'bypassPermissions' || session.bypassDisabled === false) &&
    (session.firstRootInit?.permissionMode == null ||
      session.firstRootInit.permissionMode === target)
  )
}

/** A Full access chat's first send waits briefly for the startup settings read that says whether Claude allows it. */
export async function waitForClaudeStartupSettings(
  session: Pick<
    ClaudeSession,
    'launchIntent' | 'bypassDisabled' | 'firstRootInit' | 'startupSettings'
  >,
  signal: AbortSignal | undefined
): Promise<void> {
  if (
    session.launchIntent?.permissionMode === 'bypassPermissions' &&
    session.bypassDisabled === undefined &&
    !session.firstRootInit &&
    session.startupSettings
  ) {
    await waitForPromiseWithSignal(
      Promise.race([
        session.startupSettings,
        delay(CLAUDE_STARTUP_SETTINGS_WAIT_MS, undefined, { ref: false, signal })
      ]),
      signal
    )
  }
}
