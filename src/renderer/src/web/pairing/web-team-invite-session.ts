// Reactive store for the active browser/remote team-invite session role (server-authoritative via status.get).
import { useSyncExternalStore } from 'react'
import {
  isTeamInviteRole,
  type TeamInviteRole,
  type TeamInviteSessionInfo
} from '../../../../shared/bots/team-invites'

let currentSession: TeamInviteSessionInfo | null = null
const listeners = new Set<() => void>()

function emit(): void {
  for (const listener of listeners) {
    listener()
  }
}

export function setWebTeamInviteSession(next: TeamInviteSessionInfo | null): void {
  if (
    currentSession?.botId === next?.botId &&
    currentSession?.role === next?.role &&
    currentSession?.memberId === next?.memberId &&
    currentSession?.inviteId === next?.inviteId &&
    currentSession?.displayName === next?.displayName &&
    currentSession?.botName === next?.botName
  ) {
    return
  }
  currentSession = next
  emit()
}

function readObjectProp(obj: object, key: string): unknown {
  return key in obj ? Reflect.get(obj, key) : undefined
}

export function parseTeamInviteSessionInfo(value: unknown): TeamInviteSessionInfo | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return null
  }
  const botId = readObjectProp(value, 'botId')
  const role = readObjectProp(value, 'role')
  const memberId = readObjectProp(value, 'memberId')
  const inviteId = readObjectProp(value, 'inviteId')
  const displayName = readObjectProp(value, 'displayName')
  const botName = readObjectProp(value, 'botName')
  if (
    typeof botId !== 'string' ||
    !botId ||
    !isTeamInviteRole(role) ||
    typeof memberId !== 'string' ||
    !memberId ||
    typeof inviteId !== 'string' ||
    !inviteId ||
    typeof displayName !== 'string'
  ) {
    return null
  }
  return {
    botId,
    role,
    memberId,
    inviteId,
    displayName,
    ...(typeof botName === 'string' && botName ? { botName } : {})
  }
}

/** Update invite session only from status.get payloads (never wipe on ordinary RPC responses). */
export function updateWebTeamInviteSessionFromResult(result: object): void {
  const hasInviteSession = 'teamInviteSession' in result
  const isStatusPayload = 'deviceScope' in result || 'graphStatus' in result
  if (!hasInviteSession && !isStatusPayload) {
    return
  }
  setWebTeamInviteSession(parseTeamInviteSessionInfo(readObjectProp(result, 'teamInviteSession')))
}

export function readWebTeamInviteSession(): TeamInviteSessionInfo | null {
  return currentSession
}

export function readWebTeamInviteRole(): TeamInviteRole | null {
  return currentSession?.role ?? null
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function useWebTeamInviteSession(): TeamInviteSessionInfo | null {
  return useSyncExternalStore(subscribe, readWebTeamInviteSession, () => null)
}

/** True when the active browser/remote session is a strictly read-only `viewer` invite. */
export function useWebTeamInviteReadOnly(): boolean {
  return useWebTeamInviteSession()?.role === 'viewer'
}
