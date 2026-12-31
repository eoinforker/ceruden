// Adapted from nexu-io/open-design (Apache-2.0). Copyright 2026 Open Design contributors.
// Modified for Ceruden (2026): adapted to Electron webview / React 19 / Tailwind v4 tokens.
// See resources/licenses/open-design/LICENSE for full license text.

import {
  CRITIQUE_PANELIST_ROLES,
  CRITIQUE_ROLE_WEIGHTS,
  type CritiqueAction,
  type CritiquePanelistRole,
  type CritiquePanelistView,
  type CritiqueRound,
  type CritiqueScorePoint,
  type CritiqueState
} from './types'

export * from './types'

export function createInitialCritiqueState(): CritiqueState {
  return { phase: 'idle' }
}

const VALID_ROLES = new Set<string>(CRITIQUE_PANELIST_ROLES)

function isValidRole(role: unknown): role is CritiquePanelistRole {
  return typeof role === 'string' && VALID_ROLES.has(role)
}

function isValidRound(n: unknown): n is number {
  return typeof n === 'number' && Number.isInteger(n) && n >= 1
}

function normalizeScale(scale: unknown): number {
  return typeof scale === 'number' && Number.isFinite(scale) && scale > 0 ? scale : 10
}

function clampScore(value: unknown, scale: number): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return null
  }
  return Math.min(scale, Math.max(0, value))
}

function bestFiniteRound(
  rounds: readonly CritiqueRound[]
): { round: number; composite: number } | null {
  let best: { round: number; composite: number } | null = null
  for (const round of rounds) {
    if (typeof round.composite === 'number' && Number.isFinite(round.composite)) {
      if (!best || round.composite > best.composite) {
        best = { round: round.n, composite: round.composite }
      }
    }
  }
  return best
}

/**
 * Compute weighted composite score using `CRITIQUE_ROLE_WEIGHTS`
 * (`designer: 0, critic: 0.4, brand: 0.2, a11y: 0.2, copy: 0.2`).
 */
export function computeWeightedComposite(
  scores: Partial<Record<CritiquePanelistRole, number>>,
  scale = 10
): number | null {
  if (!scores || typeof scores !== 'object') {
    return null
  }
  const hi = normalizeScale(scale)
  const items: { clamped: number; weight: number }[] = []
  let totalWeight = 0
  for (const role of CRITIQUE_PANELIST_ROLES) {
    const weight = CRITIQUE_ROLE_WEIGHTS[role]
    const clamped = Object.hasOwn(scores, role) ? clampScore(scores[role], hi) : null
    if (weight > 0 && clamped !== null) {
      items.push({ clamped, weight })
      totalWeight += weight
    }
  }
  if (totalWeight <= 0) {
    return null
  }
  let avg = 0
  for (const item of items) {
    avg += item.clamped * (item.weight / totalWeight)
  }
  if (!Number.isFinite(avg)) {
    return null
  }
  const clampedAvg = Math.min(hi, Math.max(0, avg))
  return Math.abs(clampedAvg) > 1e13 ? clampedAvg : Math.round(clampedAvg * 100) / 100
}

export function getCritiqueScoreHistory(state: CritiqueState): CritiqueScorePoint[] {
  if (state.phase === 'idle') {
    return []
  }
  const threshold = state.config.threshold
  return state.rounds
    .filter(
      (round): round is CritiqueRound & { composite: number } =>
        typeof round.composite === 'number' && Number.isFinite(round.composite)
    )
    .map((round) => ({
      round: round.n,
      composite: round.composite,
      meetsThreshold: round.composite >= threshold
    }))
}

function withRound(
  rounds: CritiqueRound[],
  n: number,
  mutate: (round: CritiqueRound) => void
): CritiqueRound[] {
  const index = rounds.findIndex((round) => round.n === n)
  if (index === -1) {
    const seeded: CritiqueRound = { n, mustFix: 0, panelists: {} }
    mutate(seeded)
    return [...rounds, seeded].sort((a, b) => a.n - b.n)
  }
  const next = rounds.slice()
  const cloned: CritiqueRound = { ...next[index], panelists: { ...next[index].panelists } }
  mutate(cloned)
  next[index] = cloned
  return next
}

function ensurePanelist(round: CritiqueRound, role: CritiquePanelistRole): CritiquePanelistView {
  const current = Object.hasOwn(round.panelists, role) ? round.panelists[role] : undefined
  const cloned: CritiquePanelistView = current
    ? {
        dims: current.dims.slice(),
        mustFixes: current.mustFixes.slice(),
        score: current.score,
        verdict: current.verdict
      }
    : { dims: [], mustFixes: [] }
  round.panelists[role] = cloned
  return cloned
}

function isTerminalPhase(phase: CritiqueState['phase']): boolean {
  return (
    phase === 'shipped' || phase === 'degraded' || phase === 'interrupted' || phase === 'failed'
  )
}

/** Pure reducer over Critique Theater lifecycle events. Terminal phases are sticky per runId. */
export function critiqueReducer(state: CritiqueState, action: CritiqueAction): CritiqueState {
  if (action.type === '__reset__') {
    return state.phase === 'idle' ? state : createInitialCritiqueState()
  }
  if (action.type === 'run_started') {
    if (!action.runId || (state.phase !== 'idle' && state.runId === action.runId)) {
      return state
    }
    const scale = normalizeScale(action.scale)
    const cast = Array.isArray(action.cast)
      ? Array.from(new Set(action.cast.filter(isValidRole)))
      : []
    return {
      phase: 'running',
      runId: action.runId,
      config: {
        cast,
        maxRounds: isValidRound(action.maxRounds) ? action.maxRounds : 1,
        threshold: clampScore(action.threshold, scale) ?? 0,
        scale
      },
      rounds: [],
      activeRound: 1,
      activePanelist: null,
      warnings: []
    }
  }
  if (state.phase === 'idle' || state.runId !== action.runId) {
    return state
  }
  if (action.type === 'parser_warning') {
    const position = Number.isFinite(action.position) ? action.position : 0
    return { ...state, warnings: [...state.warnings, { kind: action.kind, position }] }
  }
  if (isTerminalPhase(state.phase) || state.phase !== 'running') {
    return state
  }
  const { scale } = state.config

  switch (action.type) {
    case 'panelist_open':
      if (!isValidRound(action.round) || !isValidRole(action.role)) {
        return state
      }
      return {
        ...state,
        rounds: withRound(state.rounds, action.round, (round) => {
          ensurePanelist(round, action.role)
        }),
        activeRound: Math.max(state.activeRound, action.round),
        activePanelist: action.round >= state.activeRound ? action.role : state.activePanelist
      }
    case 'panelist_dim': {
      const dimScore = clampScore(action.dimScore, scale)
      if (!isValidRound(action.round) || !isValidRole(action.role) || dimScore === null) {
        return state
      }
      return {
        ...state,
        rounds: withRound(state.rounds, action.round, (round) => {
          const dims = ensurePanelist(round, action.role).dims
          const idx = dims.findIndex((dim) => dim.name === action.dimName)
          const nextDim = { name: action.dimName, score: dimScore, note: action.dimNote }
          if (idx === -1) {
            dims.push(nextDim)
          } else {
            dims[idx] = nextDim
          }
        })
      }
    }
    case 'panelist_must_fix':
      if (!isValidRound(action.round) || !isValidRole(action.role)) {
        return state
      }
      return {
        ...state,
        rounds: withRound(state.rounds, action.round, (round) => {
          const fixes = ensurePanelist(round, action.role).mustFixes
          if (!fixes.includes(action.text)) {
            fixes.push(action.text)
            round.mustFix += 1
          }
        })
      }
    case 'panelist_close': {
      const score = clampScore(action.score, scale)
      if (!isValidRound(action.round) || !isValidRole(action.role) || score === null) {
        return state
      }
      const matchesActive =
        state.activePanelist === action.role && state.activeRound === action.round
      return {
        ...state,
        rounds: withRound(state.rounds, action.round, (round) => {
          const panelist = ensurePanelist(round, action.role)
          panelist.score = score
          if (action.verdict !== undefined) {
            panelist.verdict = action.verdict
          }
        }),
        activePanelist: matchesActive ? null : state.activePanelist
      }
    }
    case 'round_end': {
      const composite = clampScore(action.composite, scale)
      if (!isValidRound(action.round) || composite === null) {
        return state
      }
      const candidateRound = action.decision === 'continue' ? action.round + 1 : action.round
      const activeRound = Math.max(state.activeRound, candidateRound)
      const clearActive = action.round === state.activeRound || activeRound > state.activeRound
      return {
        ...state,
        rounds: withRound(state.rounds, action.round, (round) => {
          round.composite = composite
          round.decision = action.decision
          round.decisionReason = action.reason
        }),
        activeRound,
        activePanelist: clearActive ? null : state.activePanelist
      }
    }
    case 'ship':
    case 'degraded':
    case 'interrupted':
    case 'failed': {
      const base = {
        runId: state.runId,
        config: state.config,
        rounds: state.rounds,
        warnings: state.warnings
      }
      if (action.type === 'degraded') {
        return {
          phase: 'degraded',
          ...base,
          degraded: { reason: action.reason, adapter: action.adapter }
        }
      }
      if (action.type === 'failed') {
        return { phase: 'failed', ...base, cause: action.cause }
      }
      const fallback = bestFiniteRound(state.rounds)
      const composite = clampScore(action.composite, scale) ?? fallback?.composite ?? 0
      if (action.type === 'interrupted') {
        return {
          phase: 'interrupted',
          ...base,
          bestRound: isValidRound(action.bestRound) ? action.bestRound : (fallback?.round ?? 0),
          composite
        }
      }
      return {
        phase: 'shipped',
        ...base,
        final: {
          composite,
          round: isValidRound(action.round) ? action.round : (fallback?.round ?? state.activeRound),
          status: action.status,
          summary: action.summary
        }
      }
    }
  }
}
