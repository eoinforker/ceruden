// Pure-TS stateful post-edit visual verification gate.
// Distinguishes a captured screenshot from one actually delivered to the model on a later turn.

export type VisualCheckStatus = 'clean' | 'dirty' | 'captured' | 'seenByModel'

export type VisualTargetState = {
  target: string
  status: Exclude<VisualCheckStatus, 'clean'>
  editRevision: number
  capturedRevision: number | null
  seenRevision: number | null
  captureTurn: number | null
  seenTurn: number | null
}

export type VisualCheckSummary = {
  ok: boolean
  turn: number
  dirty: string[]
  awaitingView: string[]
  seenByModel: string[]
  unchecked: string[]
  targets: VisualTargetState[]
}

export type VisualCheckFinishDecision =
  | { allowed: true }
  | {
      allowed: false
      unchecked: string[]
      dirty: string[]
      awaitingView: string[]
      message: string
    }

export type VisualCheckGateSnapshot = {
  turn: number
  targets: VisualTargetState[]
}

export type RecordSeenOptions = {
  turn?: number
  capturedRevision?: number
}

function normalizeTarget(raw: string): string | null {
  if (typeof raw !== 'string') {
    return null
  }
  const trimmed = raw.trim()
  return trimmed.length > 0 ? trimmed : null
}

function isValidTurn(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0
}

function isValidRevision(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 1
}

function cloneState(state: VisualTargetState): VisualTargetState {
  return { ...state }
}

/** Tracks edited UI targets until a fresh screenshot is both captured and seen in a later turn. */
export class VisualCheckGate {
  private turn: number
  private readonly targets = new Map<string, VisualTargetState>()

  constructor(initialTurn = 0) {
    this.turn = isValidTurn(initialTurn) ? initialTurn : 0
  }

  get currentTurn(): number {
    return this.turn
  }

  advanceTurn(): number {
    this.turn += 1
    return this.turn
  }

  markDirty(rawTarget: string): number | null {
    const target = normalizeTarget(rawTarget)
    if (!target) {
      return null
    }
    const existing = this.targets.get(target)
    const editRevision = existing ? existing.editRevision + 1 : 1
    this.targets.set(target, {
      target,
      status: 'dirty',
      editRevision,
      capturedRevision: null,
      seenRevision: null,
      captureTurn: null,
      seenTurn: null
    })
    return editRevision
  }

  markAllDirty(): number {
    let count = 0
    for (const [target, state] of this.targets) {
      this.targets.set(target, {
        target,
        status: 'dirty',
        editRevision: state.editRevision + 1,
        capturedRevision: null,
        seenRevision: null,
        captureTurn: null,
        seenTurn: null
      })
      count += 1
    }
    return count
  }

  /** Records a fresh screenshot for a tracked target. Returns the captured revision, or null if ignored. */
  recordCapture(rawTarget: string, captureTurn: number = this.turn): number | null {
    const target = normalizeTarget(rawTarget)
    if (!target || !isValidTurn(captureTurn)) {
      return null
    }
    const state = this.targets.get(target)
    if (!state) {
      return null
    }
    if (captureTurn > this.turn) {
      this.turn = captureTurn
    }
    if (state.seenRevision === state.editRevision && state.status === 'seenByModel') {
      return state.editRevision
    }
    this.targets.set(target, {
      ...state,
      status: 'captured',
      capturedRevision: state.editRevision,
      captureTurn,
      seenRevision: null,
      seenTurn: null
    })
    return state.editRevision
  }

  /** Marks a target's current captured screenshot as seen by the model in a strictly later turn. */
  recordSeen(rawTarget: string, options: RecordSeenOptions = {}): boolean {
    const target = normalizeTarget(rawTarget)
    if (!target) {
      return false
    }
    const seenTurn = options.turn ?? this.turn
    if (!isValidTurn(seenTurn)) {
      return false
    }
    const state = this.targets.get(target)
    if (
      !state ||
      state.capturedRevision !== state.editRevision ||
      state.captureTurn === null ||
      seenTurn <= state.captureTurn
    ) {
      return false
    }
    if (
      options.capturedRevision !== undefined &&
      options.capturedRevision !== state.capturedRevision
    ) {
      return false
    }
    if (seenTurn > this.turn) {
      this.turn = seenTurn
    }
    this.targets.set(target, {
      ...state,
      status: 'seenByModel',
      seenRevision: state.editRevision,
      seenTurn
    })
    return true
  }

  /** Promotes all targets captured on an earlier turn to `seenByModel` once delivered to the model. */
  flushCapturedAsSeen(seenTurn: number = this.turn): string[] {
    if (!isValidTurn(seenTurn)) {
      return []
    }
    const promoted: string[] = []
    for (const [target, state] of this.targets) {
      if (state.status === 'captured' && this.recordSeen(target, { turn: seenTurn })) {
        promoted.push(target)
      }
    }
    return promoted.sort()
  }

  clearTarget(rawTarget: string): boolean {
    const target = normalizeTarget(rawTarget)
    return target ? this.targets.delete(target) : false
  }

  reset(): void {
    this.targets.clear()
  }

  getStatus(rawTarget: string): VisualCheckStatus {
    const target = normalizeTarget(rawTarget)
    return target ? (this.targets.get(target)?.status ?? 'clean') : 'clean'
  }

  getTargetState(rawTarget: string): VisualTargetState | null {
    const target = normalizeTarget(rawTarget)
    const state = target ? this.targets.get(target) : undefined
    return state ? cloneState(state) : null
  }

  getSummary(): VisualCheckSummary {
    const dirty: string[] = []
    const awaitingView: string[] = []
    const seenByModel: string[] = []
    for (const state of this.targets.values()) {
      if (state.status === 'dirty') {
        dirty.push(state.target)
      } else if (state.status === 'captured') {
        awaitingView.push(state.target)
      } else {
        seenByModel.push(state.target)
      }
    }
    dirty.sort()
    awaitingView.sort()
    seenByModel.sort()
    const unchecked = [...dirty, ...awaitingView].sort()
    const targets = [...this.targets.values()]
      .sort((a, b) => (a.target < b.target ? -1 : a.target > b.target ? 1 : 0))
      .map(cloneState)
    return {
      ok: unchecked.length === 0,
      turn: this.turn,
      dirty,
      awaitingView,
      seenByModel,
      unchecked,
      targets
    }
  }

  formatReminder(): string | null {
    const summary = this.getSummary()
    if (summary.ok) {
      return null
    }
    const parts: string[] = []
    if (summary.dirty.length > 0) {
      parts.push(`needs capture: ${summary.dirty.join(', ')}`)
    }
    if (summary.awaitingView.length > 0) {
      parts.push(`captured, awaiting view: ${summary.awaitingView.join(', ')}`)
    }
    return `Visual check pending (${parts.join('; ')}).`
  }

  canFinish(options: { visionCapable?: boolean } = {}): VisualCheckFinishDecision {
    if (options.visionCapable === false) {
      return { allowed: true }
    }
    const summary = this.getSummary()
    if (summary.ok) {
      return { allowed: true }
    }
    return {
      allowed: false,
      unchecked: summary.unchecked,
      dirty: summary.dirty,
      awaitingView: summary.awaitingView,
      message: this.formatReminder() ?? 'Visual check pending.'
    }
  }

  toSnapshot(): VisualCheckGateSnapshot {
    const summary = this.getSummary()
    return { turn: summary.turn, targets: summary.targets }
  }

  static fromSnapshot(snapshot: VisualCheckGateSnapshot): VisualCheckGate {
    const gate = new VisualCheckGate(snapshot.turn)
    for (const entry of snapshot.targets) {
      const target = normalizeTarget(entry.target)
      if (!target || !isValidRevision(entry.editRevision)) {
        continue
      }
      const capturedRevision =
        entry.capturedRevision === entry.editRevision ? entry.editRevision : null
      const captureTurn =
        capturedRevision !== null && isValidTurn(entry.captureTurn) ? entry.captureTurn : null
      const seenValid =
        entry.status === 'seenByModel' &&
        capturedRevision !== null &&
        captureTurn !== null &&
        entry.seenRevision === entry.editRevision &&
        isValidTurn(entry.seenTurn) &&
        entry.seenTurn > captureTurn
      const capturedValid = capturedRevision !== null && captureTurn !== null
      gate.targets.set(target, {
        target,
        status: seenValid ? 'seenByModel' : capturedValid ? 'captured' : 'dirty',
        editRevision: entry.editRevision,
        capturedRevision: capturedValid ? capturedRevision : null,
        captureTurn: capturedValid ? captureTurn : null,
        seenRevision: seenValid ? entry.editRevision : null,
        seenTurn: seenValid ? entry.seenTurn : null
      })
    }
    return gate
  }
}

export function createVisualCheckGate(initialTurn = 0): VisualCheckGate {
  return new VisualCheckGate(initialTurn)
}
