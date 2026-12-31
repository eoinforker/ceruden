import { useCallback, useEffect, useRef, useState } from 'react'
import { createDefaultTriageStorage } from './device-store-adapter'
import { createLaptopUptimeTracker } from './laptop-uptime'
import { createThreadTriageStore } from './thread-triage-store'
import type {
  SnoozePreset,
  ThreadTriageEntry,
  ThreadTriageWakeSignal,
  TriageUndoBanner,
  UseMobileThreadTriageOptions
} from './thread-triage-types'

export const TRIAGE_UNDO_TIMEOUT_MS = 5_000
const HOUR_MS = 60 * 60_000

/** Hydrates triage and laptop uptime once, manages mutations, and owns the 5s undo timer. */
export function useMobileThreadTriage(options: UseMobileThreadTriageOptions = {}) {
  const { now = Date.now, undoTimeoutMs = TRIAGE_UNDO_TIMEOUT_MS, hosts } = options
  const [{ store, uptime }] = useState(() => {
    const storage = options.storage ?? createDefaultTriageStorage('draft')
    const outboxStorage = storage
    return {
      store: createThreadTriageStore({ storage, outboxStorage, timeOptions: options.timeOptions }),
      uptime: createLaptopUptimeTracker({ storage: options.uptimeStorage ?? storage })
    }
  })
  const [hydrated, setHydrated] = useState(false)
  const [revision, setRevision] = useState(0)
  const [undoBanner, setUndoBanner] = useState<TriageUndoBanner | null>(null)
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const activeUndoRef = useRef<string | null>(null)
  const heartbeatRef = useRef(new Map<string, string>())
  const bump = useCallback(() => setRevision((v) => v + 1), [])
  const clearUndo = useCallback(() => {
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current)
      timerRef.current = null
    }
    activeUndoRef.current = null
  }, [])
  useEffect(() => clearUndo, [clearUndo])
  useEffect(() => {
    let active = true
    void Promise.all([store.hydrate(), uptime.hydrate()]).finally(() => {
      if (active) {
        setHydrated(true)
        bump()
      }
    })
    return () => {
      active = false
    }
  }, [store, uptime, bump])
  const recordHostHeartbeat = useCallback(
    (hostId: string, online: boolean) => {
      if (!hostId) {
        return
      }
      const ts = now()
      const stamp = `${Math.floor(ts / HOUR_MS)}:${online ? '1' : '0'}`
      if (heartbeatRef.current.get(hostId) === stamp) {
        return
      }
      const wasQuiet = uptime.isOftenOffline(hostId, ts)
      heartbeatRef.current.set(hostId, stamp)
      uptime.recordHeartbeat(hostId, online, ts)
      void uptime.persist()
      if (uptime.isOftenOffline(hostId, ts) !== wasQuiet) {
        bump()
      }
    },
    [bump, now, uptime]
  )
  useEffect(() => {
    for (const host of hosts ?? []) {
      recordHostHeartbeat(host.id, host.online)
    }
  }, [hosts, recordHostHeartbeat])
  const dismissUndo = useCallback(() => {
    clearUndo()
    setUndoBanner(null)
  }, [clearUndo])
  const commit = useCallback(
    (entry: ThreadTriageEntry, undoMeta?: { action: 'settle' | 'snooze'; label?: string }) => {
      if (undoMeta) {
        clearUndo()
        const delay = Math.max(0, undoTimeoutMs)
        activeUndoRef.current = entry.threadId
        setUndoBanner({ threadId: entry.threadId, ...undoMeta, expiresAt: now() + delay })
        timerRef.current = setTimeout(dismissUndo, delay)
      } else if (activeUndoRef.current === entry.threadId) {
        dismissUndo()
      }
      bump()
      void store.persist()
      return entry
    },
    [bump, clearUndo, dismissUndo, now, store, undoTimeoutMs]
  )
  const undo = useCallback(() => {
    dismissUndo()
    const entry = store.undo(now())
    return entry ? commit(entry) : null
  }, [commit, dismissUndo, now, store])
  const settle = useCallback(
    (id: string, label?: string) => commit(store.settle(id, now()), { action: 'settle', label }),
    [commit, now, store]
  )
  const snooze = useCallback(
    (id: string, preset: SnoozePreset, customMs?: number, label?: string) =>
      commit(store.snooze(id, preset, now(), customMs), { action: 'snooze', label }),
    [commit, now, store]
  )
  const unsnooze = useCallback(
    (id: string) => commit(store.unsnooze(id, now())),
    [commit, now, store]
  )
  const restore = useCallback(
    (id: string) => commit(store.restore(id, now())),
    [commit, now, store]
  )
  return {
    hydrated,
    revision,
    undoBanner,
    settle,
    snooze,
    unsnooze,
    restore,
    undo,
    dismissUndo,
    recordHostHeartbeat,
    getState: (id: string, signal?: ThreadTriageWakeSignal) => store.getState(id, now(), signal),
    getHostUptime: (hostId: string) => uptime.getHostUptime(hostId, now()),
    isHostOftenOffline: (hostId: string) => uptime.isOftenOffline(hostId, now()),
    shouldSuppressOfflineAlert: (hostId: string, otherHostOnline: boolean) =>
      uptime.shouldSuppressOfflineAlert(hostId, { otherHostOnline, now: now() })
  } as const
}

export type MobileThreadTriage = ReturnType<typeof useMobileThreadTriage>
