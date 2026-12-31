export type ThreadTriageState = 'active' | 'settled' | 'snoozed'

export type SnoozePreset = '1h' | '3h' | 'tomorrow-morning' | 'next-week' | 'custom'

export type SnoozeTimeOptions = Readonly<{
  timeZone?: string
  utcOffsetMinutes?: number
}>

export type ThreadTriageEntry = Readonly<{
  threadId: string
  state: ThreadTriageState
  snoozedUntil?: number
  updatedAt: number
}>

export type ThreadTriageWakeSignal = Readonly<{
  pendingApproval?: boolean
  hasError?: boolean
}>

export type TriageMutationAction = 'settle' | 'snooze' | 'unsnooze' | 'restore'

export type TriageOutboxOp =
  | Readonly<{ id: string; threadId: string; action: 'settle'; timestamp: number }>
  | Readonly<{
      id: string
      threadId: string
      action: 'snooze'
      snoozedUntil: number
      timestamp: number
    }>
  | Readonly<{ id: string; threadId: string; action: 'unsnooze'; timestamp: number }>
  | Readonly<{ id: string; threadId: string; action: 'restore'; timestamp: number }>

export type TriageUndoSnapshot = Readonly<{
  threadId: string
  previous: ThreadTriageEntry | null
  applied: TriageMutationAction
  timestamp: number
}>

/** Callers wrapping `DeviceStore` must convert values with `encodeDeviceStoreValue`/`decodeDeviceStoreValue` (base64). */
export type TriageStorageAdapter = Readonly<{
  getItem: (key: string) => Promise<string | null> | string | null
  setItem: (key: string, value: string) => Promise<void> | void
}>

export type TriageOutboxSender = (op: TriageOutboxOp) => Promise<void> | void

export type TriageDrainResult = Readonly<{
  acknowledged: readonly TriageOutboxOp[]
  remaining: readonly TriageOutboxOp[]
  error?: unknown
  persistError?: unknown
}>

export type ThreadTriageStoreOptions = Readonly<{
  storage?: TriageStorageAdapter
  outboxStorage?: TriageStorageAdapter
  stateKey?: string
  outboxKey?: string
  maxUndo?: number
  timeOptions?: SnoozeTimeOptions
}>

export type ThreadTriageStore = Readonly<{
  settle: (threadId: string, now: number) => ThreadTriageEntry
  snooze: (
    threadId: string,
    preset: SnoozePreset,
    now: number,
    customMs?: number,
    options?: SnoozeTimeOptions
  ) => ThreadTriageEntry
  unsnooze: (threadId: string, now: number) => ThreadTriageEntry
  restore: (threadId: string, now: number) => ThreadTriageEntry
  undo: (now: number) => ThreadTriageEntry | null
  getEntry: (threadId: string) => ThreadTriageEntry | null
  getState: (threadId: string, now?: number, signal?: ThreadTriageWakeSignal) => ThreadTriageState
  listEntries: () => ThreadTriageEntry[]
  getOutbox: () => TriageOutboxOp[]
  getUndoStack: () => TriageUndoSnapshot[]
  drain: (sender: TriageOutboxSender) => Promise<TriageDrainResult>
  hydrate: () => Promise<void>
  persist: () => Promise<void>
}>

export type TriageHostObservation = Readonly<{ id: string; online: boolean }>

export type TriageUndoBanner = Readonly<{
  threadId: string
  action: 'settle' | 'snooze'
  label?: string
  expiresAt: number
}>

export type UseMobileThreadTriageOptions = Readonly<{
  storage?: TriageStorageAdapter
  uptimeStorage?: TriageStorageAdapter
  now?: () => number
  undoTimeoutMs?: number
  hosts?: readonly TriageHostObservation[]
  timeOptions?: SnoozeTimeOptions
}>
