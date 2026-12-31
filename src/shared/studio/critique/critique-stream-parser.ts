import {
  CRITIQUE_ROLE_ALIASES,
  extractCritiqueRoundsFromJson,
  normalizeCritiquePanelistRole,
  type ExtractedCritiqueRound
} from './critique-json-extract'
import { extractCritiqueRoundsFromMarkdown } from './critique-markdown-extract'
import { computeWeightedComposite } from './reducer'
import {
  CRITIQUE_PANELIST_ROLES,
  type CritiqueAction,
  type CritiquePanelistRole,
  type CritiqueParserWarning,
  type CritiqueRoundDecision
} from './types'

export { CRITIQUE_ROLE_ALIASES, normalizeCritiquePanelistRole }

export type ParseCritiqueOptions = {
  runId?: string
  round?: number
  scale?: number
  threshold?: number
  maxRounds?: number
  includeRunStarted?: boolean
  finalize?: boolean
}

export type CritiqueStreamParseResult = {
  actions: CritiqueAction[]
  roundsParsed: number
  panelistScores: Partial<Record<CritiquePanelistRole, number>>
  composite: number | null
  warnings: CritiqueParserWarning[]
  hasStructuredData: boolean
  summary: string
}

export type CritiqueStreamParser = {
  push: (chunk: string) => CritiqueAction[]
  finish: () => CritiqueAction[]
  getBuffer: () => string
}

function clampToScale(rawScore: number, scale: number, warnings: CritiqueParserWarning[]): number {
  if (rawScore < 0 || rawScore > scale) {
    warnings.push({ kind: 'score_clamped', position: 0 })
  }
  return Math.max(0, Math.min(scale, Math.round(rawScore * 100) / 100))
}

function emitRoundActions(
  round: ExtractedCritiqueRound,
  cfg: { runId: string; scale: number; threshold: number; maxRounds: number; finalize: boolean },
  warnings: CritiqueParserWarning[]
): {
  actions: CritiqueAction[]
  scores: Partial<Record<CritiquePanelistRole, number>>
  composite: number | null
  summary: string
} {
  const actions: CritiqueAction[] = []
  const scores: Partial<Record<CritiquePanelistRole, number>> = {}

  for (const panelist of round.panelists) {
    const score = clampToScale(panelist.score, cfg.scale, warnings)
    scores[panelist.role] = score
    actions.push({
      type: 'panelist_open',
      runId: cfg.runId,
      round: round.round,
      role: panelist.role
    })
    for (const dim of panelist.dims) {
      actions.push({
        type: 'panelist_dim',
        runId: cfg.runId,
        round: round.round,
        role: panelist.role,
        dimName: dim.name,
        dimScore: clampToScale(dim.score, cfg.scale, warnings),
        dimNote: dim.note
      })
    }
    for (const text of panelist.mustFixes) {
      actions.push({
        type: 'panelist_must_fix',
        runId: cfg.runId,
        round: round.round,
        role: panelist.role,
        text
      })
    }
    actions.push({
      type: 'panelist_close',
      runId: cfg.runId,
      round: round.round,
      role: panelist.role,
      score,
      ...(panelist.verdict ? { verdict: panelist.verdict } : {})
    })
  }

  const computed = computeWeightedComposite(scores, cfg.scale)
  let composite = computed
  if (round.statedComposite !== undefined) {
    const clampedStated = clampToScale(round.statedComposite, cfg.scale, warnings)
    if (computed !== null && Math.abs(clampedStated - computed) > 0.35) {
      warnings.push({ kind: 'composite_mismatch', position: 0 })
    }
    if (composite === null) {
      composite = clampedStated
    }
  }

  let summary = round.summary ?? ''
  if (composite !== null && cfg.finalize) {
    const meets = composite >= cfg.threshold
    const decision: CritiqueRoundDecision =
      round.decision ?? (meets || round.round >= cfg.maxRounds ? 'ship' : 'continue')
    const reason =
      round.reason ||
      (meets
        ? `Composite ${composite.toFixed(1)}/${cfg.scale} meets target ${cfg.threshold.toFixed(1)}.`
        : `Composite ${composite.toFixed(1)}/${cfg.scale} below target ${cfg.threshold.toFixed(1)}.`)
    actions.push({
      type: 'round_end',
      runId: cfg.runId,
      round: round.round,
      composite,
      decision,
      reason
    })
    summary = summary || reason
    if (round.shipRequested || decision === 'ship' || round.round >= cfg.maxRounds) {
      actions.push({
        type: 'ship',
        runId: cfg.runId,
        round: round.round,
        composite,
        status: meets ? 'shipped' : 'below_threshold',
        summary
      })
    }
  }
  return { actions, scores, composite, summary }
}

/** Parse agent Markdown/JSON critique replies into structured Critique Theater actions. */
export function parseCritiqueStreamBlock(
  rawText: string,
  options: ParseCritiqueOptions = {}
): CritiqueStreamParseResult {
  const runId = options.runId?.trim() || 'critique-parsed-run'
  const defaultRound = Math.max(1, Math.round(options.round ?? 1))
  const scale = options.scale && options.scale > 0 ? options.scale : 10
  const threshold = options.threshold ?? 8.5
  const maxRounds = Math.max(1, Math.round(options.maxRounds ?? 1))
  const finalize = options.finalize !== false
  const warnings: CritiqueParserWarning[] = []

  const jsonRounds = extractCritiqueRoundsFromJson(rawText, defaultRound, warnings)
  const rounds =
    jsonRounds.length > 0 ? jsonRounds : extractCritiqueRoundsFromMarkdown(rawText, defaultRound)

  if (rounds.length === 0) {
    return {
      actions: [],
      roundsParsed: 0,
      panelistScores: {},
      composite: null,
      warnings,
      hasStructuredData: false,
      summary: ''
    }
  }

  const actions: CritiqueAction[] = []
  if (options.includeRunStarted) {
    actions.push({
      type: 'run_started',
      runId,
      cast: [...CRITIQUE_PANELIST_ROLES],
      maxRounds: Math.max(maxRounds, rounds.at(-1)?.round ?? 1),
      threshold,
      scale
    })
  }

  let latestScores: Partial<Record<CritiquePanelistRole, number>> = {}
  let latestComposite: number | null = null
  let latestSummary = ''

  for (let i = 0; i < rounds.length; i += 1) {
    const res = emitRoundActions(
      rounds[i],
      { runId, scale, threshold, maxRounds, finalize: finalize || i < rounds.length - 1 },
      warnings
    )
    actions.push(...res.actions)
    latestScores = res.scores
    if (res.composite !== null) {
      latestComposite = res.composite
    }
    if (res.summary) {
      latestSummary = res.summary
    }
  }

  for (const warning of warnings) {
    actions.push({ type: 'parser_warning', runId, kind: warning.kind, position: warning.position })
  }

  return {
    actions,
    roundsParsed: rounds.length,
    panelistScores: latestScores,
    composite: latestComposite,
    warnings,
    hasStructuredData: true,
    summary: latestSummary
  }
}

function actionFingerprint(action: CritiqueAction): string {
  switch (action.type) {
    case '__reset__':
      return '__reset__'
    case 'run_started':
      return `start:${action.runId}`
    case 'panelist_open':
      return `open:${action.round}:${action.role}`
    case 'panelist_dim':
      return `dim:${action.round}:${action.role}:${action.dimName}:${action.dimScore}`
    case 'panelist_must_fix':
      return `fix:${action.round}:${action.role}:${action.text}`
    case 'panelist_close':
      return `close:${action.round}:${action.role}:${action.score}:${action.verdict ?? ''}`
    case 'round_end':
      return `end:${action.round}:${action.composite}:${action.decision}`
    case 'ship':
      return `ship:${action.round}:${action.status}`
    case 'parser_warning':
      return `warn:${action.kind}:${action.position}`
    case 'degraded':
    case 'interrupted':
    case 'failed':
      return JSON.stringify(action)
  }
}

/** Create an incremental streaming parser emitting deduplicated `CritiqueAction`s per chunk. */
export function createCritiqueStreamParser(
  options: ParseCritiqueOptions = {}
): CritiqueStreamParser {
  let buffer = ''
  const emitted = new Set<string>()
  const collect = (finalize: boolean): CritiqueAction[] => {
    const fresh: CritiqueAction[] = []
    for (const action of parseCritiqueStreamBlock(buffer, { ...options, finalize }).actions) {
      const fp = actionFingerprint(action)
      if (!emitted.has(fp)) {
        emitted.add(fp)
        fresh.push(action)
      }
    }
    return fresh
  }
  return {
    push: (chunk: string) => {
      buffer += chunk
      return collect(false)
    },
    finish: () => collect(true),
    getBuffer: () => buffer
  }
}
