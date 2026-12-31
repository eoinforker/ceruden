import { describe, expect, it } from 'vitest'
import {
  createVisualCheckGate,
  VisualCheckGate,
  type VisualCheckGateSnapshot
} from '../visual-check-gate'

describe('VisualCheckGate', () => {
  it('starts clean and ignores blank targets', () => {
    const gate = createVisualCheckGate()
    expect(gate.currentTurn).toBe(0)
    expect(gate.getStatus('/home')).toBe('clean')
    expect(gate.getTargetState('/home')).toBeNull()
    expect(gate.markDirty('   ')).toBeNull()
    expect(gate.recordCapture('/home')).toBeNull()
    expect(gate.recordSeen('/home')).toBe(false)
    expect(gate.getSummary()).toEqual({
      ok: true,
      turn: 0,
      dirty: [],
      awaitingView: [],
      seenByModel: [],
      unchecked: [],
      targets: []
    })
    expect(gate.formatReminder()).toBeNull()
    expect(gate.canFinish()).toEqual({ allowed: true })
  })

  it('distinguishes captured from seenByModel and requires a strictly subsequent turn', () => {
    const gate = createVisualCheckGate(1)
    expect(gate.markDirty('  /settings  ')).toBe(1)
    expect(gate.getStatus('/settings')).toBe('dirty')
    expect(gate.canFinish()).toMatchObject({
      allowed: false,
      dirty: ['/settings'],
      awaitingView: [],
      unchecked: ['/settings']
    })

    // Capturing moves dirty -> captured, still blocking finish until a later turn views it.
    expect(gate.recordCapture('/settings')).toBe(1)
    expect(gate.getStatus('/settings')).toBe('captured')
    expect(gate.recordSeen('/settings')).toBe(false)
    expect(gate.recordSeen('/settings', { turn: 0 })).toBe(false)
    expect(gate.recordSeen('/settings', { turn: 1 })).toBe(false)
    expect(gate.getStatus('/settings')).toBe('captured')
    expect(gate.canFinish()).toMatchObject({
      allowed: false,
      dirty: [],
      awaitingView: ['/settings'],
      unchecked: ['/settings']
    })
    expect(gate.formatReminder()).toBe('Visual check pending (captured, awaiting view: /settings).')

    // Viewing in a later turn promotes captured -> seenByModel.
    expect(gate.advanceTurn()).toBe(2)
    expect(gate.recordSeen('/settings', { capturedRevision: 99 })).toBe(false)
    expect(gate.recordSeen('/settings', { capturedRevision: 1 })).toBe(true)
    expect(gate.getStatus('/settings')).toBe('seenByModel')
    expect(gate.canFinish()).toEqual({ allowed: true })
    expect(gate.formatReminder()).toBeNull()
    expect(gate.getTargetState('/settings')).toEqual({
      target: '/settings',
      status: 'seenByModel',
      editRevision: 1,
      capturedRevision: 1,
      seenRevision: 1,
      captureTurn: 1,
      seenTurn: 2
    })
  })

  it('invalidates captured and seenByModel targets back to dirty on any new edit or markAllDirty', () => {
    const gate = createVisualCheckGate(1)
    gate.markDirty('/a')
    gate.markDirty('/b')
    const revA = gate.recordCapture('/a')
    expect(revA).toBe(1)
    gate.recordCapture('/b')
    gate.advanceTurn()
    expect(gate.flushCapturedAsSeen()).toEqual(['/a', '/b'])
    expect(gate.canFinish()).toEqual({ allowed: true })

    // Re-editing /a clears its verification while leaving /b seenByModel.
    expect(gate.markDirty('/a')).toBe(2)
    expect(gate.getStatus('/a')).toBe('dirty')
    expect(gate.getStatus('/b')).toBe('seenByModel')
    gate.advanceTurn()
    expect(gate.recordSeen('/a', { capturedRevision: revA! })).toBe(false)

    // Re-capture on turn 3, then markAllDirty invalidates both /a (captured) and /b (seenByModel).
    expect(gate.recordCapture('/a')).toBe(2)
    expect(gate.markAllDirty()).toBe(2)
    expect(gate.getSummary()).toMatchObject({
      ok: false,
      dirty: ['/a', '/b'],
      awaitingView: [],
      seenByModel: [],
      unchecked: ['/a', '/b']
    })
    expect(gate.getTargetState('/a')?.editRevision).toBe(3)
    expect(gate.getTargetState('/b')?.editRevision).toBe(2)
  })

  it('promotes only prior-turn captures on flushCapturedAsSeen and allows non-vision finish', () => {
    const gate = createVisualCheckGate(1)
    gate.markDirty('/old')
    gate.recordCapture('/old')
    gate.advanceTurn()
    gate.markDirty('/same-turn')
    gate.recordCapture('/same-turn')
    gate.markDirty('/uncaptured')

    expect(gate.flushCapturedAsSeen()).toEqual(['/old'])
    expect(gate.getSummary()).toMatchObject({
      ok: false,
      dirty: ['/uncaptured'],
      awaitingView: ['/same-turn'],
      seenByModel: ['/old']
    })
    expect(gate.formatReminder()).toBe(
      'Visual check pending (needs capture: /uncaptured; captured, awaiting view: /same-turn).'
    )
    expect(gate.canFinish({ visionCapable: false })).toEqual({ allowed: true })
  })

  it('round-trips snapshots safely, clones state, and downgrades inconsistent snapshot entries', () => {
    const gate = createVisualCheckGate(2)
    gate.markDirty('/panel')
    gate.recordCapture('/panel')
    gate.advanceTurn()
    gate.recordSeen('/panel')

    const snapshot = gate.toSnapshot()
    snapshot.targets[0]!.status = 'dirty'
    expect(gate.getStatus('/panel')).toBe('seenByModel')

    const corrupted: VisualCheckGateSnapshot = {
      turn: -5,
      targets: [
        {
          target: '/ok',
          status: 'seenByModel',
          editRevision: 2,
          capturedRevision: 2,
          seenRevision: 2,
          captureTurn: 1,
          seenTurn: 2
        },
        {
          target: '/same-turn-seen',
          status: 'seenByModel',
          editRevision: 1,
          capturedRevision: 1,
          seenRevision: 1,
          captureTurn: 2,
          seenTurn: 2
        },
        {
          target: '/stale-capture',
          status: 'captured',
          editRevision: 3,
          capturedRevision: 2,
          seenRevision: null,
          captureTurn: 1,
          seenTurn: null
        },
        {
          target: '   ',
          status: 'dirty',
          editRevision: 1,
          capturedRevision: null,
          seenRevision: null,
          captureTurn: null,
          seenTurn: null
        }
      ]
    }
    const restored = VisualCheckGate.fromSnapshot(corrupted)
    expect(restored.currentTurn).toBe(0)
    expect(restored.getStatus('/ok')).toBe('seenByModel')
    expect(restored.getStatus('/same-turn-seen')).toBe('captured')
    expect(restored.getStatus('/stale-capture')).toBe('dirty')
    expect(restored.getSummary().targets).toHaveLength(3)
    expect(restored.clearTarget('/stale-capture')).toBe(true)
    restored.reset()
    expect(restored.getSummary().ok).toBe(true)
  })
})
