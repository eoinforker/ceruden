// Adapted from nexu-io/open-design (Apache-2.0). Copyright 2026 Open Design contributors.
// Modified for Ceruden (2026): adapted to Electron webview / React 19 / Tailwind v4 tokens.
// See resources/licenses/open-design/LICENSE for full license text.

export const CRITIQUE_PANELIST_ROLES = ['designer', 'critic', 'brand', 'a11y', 'copy'] as const

export type CritiquePanelistRole = (typeof CRITIQUE_PANELIST_ROLES)[number]

/** Frozen v1 composite weights matching OpenDesign Critique Theater contracts. */
export const CRITIQUE_ROLE_WEIGHTS: Readonly<Record<CritiquePanelistRole, number>> = {
  designer: 0,
  critic: 0.4,
  brand: 0.2,
  a11y: 0.2,
  copy: 0.2
}

export type CritiqueRoundDecision = 'continue' | 'ship'
export type CritiqueShipStatus = 'shipped' | 'below_threshold' | 'timed_out' | 'interrupted'
export type CritiqueDegradedReason =
  | 'malformed_block'
  | 'oversize_block'
  | 'adapter_unsupported'
  | 'protocol_version_mismatch'
  | 'missing_artifact'
export type CritiqueFailedCause =
  | 'cli_exit_nonzero'
  | 'per_round_timeout'
  | 'total_timeout'
  | 'orchestrator_internal'
export type CritiqueParserWarningKind =
  | 'weak_debate'
  | 'unknown_role'
  | 'score_clamped'
  | 'composite_mismatch'
  | 'duplicate_ship'

export type CritiquePanelEvent =
  | {
      type: 'run_started'
      runId: string
      cast: CritiquePanelistRole[]
      maxRounds: number
      threshold: number
      scale: number
    }
  | { type: 'panelist_open'; runId: string; round: number; role: CritiquePanelistRole }
  | {
      type: 'panelist_dim'
      runId: string
      round: number
      role: CritiquePanelistRole
      dimName: string
      dimScore: number
      dimNote: string
    }
  | {
      type: 'panelist_must_fix'
      runId: string
      round: number
      role: CritiquePanelistRole
      text: string
    }
  | {
      type: 'panelist_close'
      runId: string
      round: number
      role: CritiquePanelistRole
      score: number
      verdict?: string
    }
  | {
      type: 'round_end'
      runId: string
      round: number
      composite: number
      decision: CritiqueRoundDecision
      reason: string
    }
  | {
      type: 'ship'
      runId: string
      round: number
      composite: number
      status: CritiqueShipStatus
      summary: string
    }
  | { type: 'degraded'; runId: string; reason: CritiqueDegradedReason; adapter: string }
  | { type: 'interrupted'; runId: string; bestRound: number; composite: number }
  | { type: 'failed'; runId: string; cause: CritiqueFailedCause }
  | { type: 'parser_warning'; runId: string; kind: CritiqueParserWarningKind; position: number }

export type CritiqueResetAction = { type: '__reset__' }
export type CritiqueAction = CritiquePanelEvent | CritiqueResetAction

export type CritiqueDimScore = {
  name: string
  score: number
  note: string
}

export type CritiquePanelistView = {
  dims: CritiqueDimScore[]
  mustFixes: string[]
  score?: number
  verdict?: string
}

export type CritiqueRound = {
  n: number
  composite?: number
  mustFix: number
  decision?: CritiqueRoundDecision
  decisionReason?: string
  panelists: Partial<Record<CritiquePanelistRole, CritiquePanelistView>>
}

export type CritiqueRunConfig = {
  cast: CritiquePanelistRole[]
  maxRounds: number
  threshold: number
  scale: number
}

export type CritiqueParserWarning = {
  kind: CritiqueParserWarningKind
  position: number
}

export type CritiqueScorePoint = {
  round: number
  composite: number
  meetsThreshold: boolean
}

type CritiqueBaseRunState = {
  runId: string
  config: CritiqueRunConfig
  rounds: CritiqueRound[]
  warnings: CritiqueParserWarning[]
}

export type CritiqueState =
  | { phase: 'idle' }
  | (CritiqueBaseRunState & {
      phase: 'running'
      activeRound: number
      activePanelist: CritiquePanelistRole | null
    })
  | (CritiqueBaseRunState & {
      phase: 'shipped'
      final: { composite: number; round: number; status: CritiqueShipStatus; summary: string }
    })
  | (CritiqueBaseRunState & {
      phase: 'degraded'
      degraded: { reason: CritiqueDegradedReason; adapter: string }
    })
  | (CritiqueBaseRunState & {
      phase: 'interrupted'
      bestRound: number
      composite: number
    })
  | (CritiqueBaseRunState & {
      phase: 'failed'
      cause: CritiqueFailedCause
    })
