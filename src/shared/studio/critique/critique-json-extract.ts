import type {
  CritiqueDimScore,
  CritiquePanelistRole,
  CritiqueParserWarning,
  CritiqueRoundDecision
} from './types'

export type ExtractedPanelist = {
  role: CritiquePanelistRole
  rawRole: string
  score: number
  verdict?: string
  dims: CritiqueDimScore[]
  mustFixes: string[]
}

export type ExtractedCritiqueRound = {
  round: number
  panelists: ExtractedPanelist[]
  statedComposite?: number
  decision?: CritiqueRoundDecision
  reason?: string
  summary?: string
  shipRequested?: boolean
}

export const CRITIQUE_ROLE_ALIASES: Readonly<Record<string, CritiquePanelistRole>> = {
  designer: 'designer',
  design: 'designer',
  visual: 'designer',
  ux: 'designer',
  ui: 'designer',
  critic: 'critic',
  engineer: 'critic',
  engineering: 'critic',
  frontend: 'critic',
  systems: 'critic',
  brand: 'brand',
  product: 'brand',
  pm: 'brand',
  strategy: 'brand',
  a11y: 'a11y',
  accessibility: 'a11y',
  wcag: 'a11y',
  copy: 'copy',
  content: 'copy',
  writer: 'copy',
  microcopy: 'copy'
}

export function normalizeCritiquePanelistRole(raw: string): CritiquePanelistRole | null {
  const key = raw
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .split(/\s+/)[0]
  return key ? (CRITIQUE_ROLE_ALIASES[key] ?? null) : null
}

function asFiniteNumber(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value
  }
  if (typeof value === 'string') {
    const match = value.match(/(-?\d+(?:\.\d+)?)/)
    if (match) {
      const parsed = Number(match[1])
      return Number.isFinite(parsed) ? parsed : null
    }
  }
  return null
}

function normalizeStringList(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return []
  }
  return value
    .map((item) => {
      if (typeof item === 'string') {
        return item.trim()
      }
      if (item && typeof item === 'object') {
        const obj = item as Record<string, unknown>
        const text = obj.text ?? obj.summary ?? obj.message ?? obj.title
        return typeof text === 'string' ? text.trim() : ''
      }
      return ''
    })
    .filter(Boolean)
}

function normalizeDims(value: unknown): CritiqueDimScore[] {
  if (!Array.isArray(value)) {
    return []
  }
  const out: CritiqueDimScore[] = []
  for (const item of value) {
    if (!item || typeof item !== 'object') {
      continue
    }
    const obj = item as Record<string, unknown>
    const name = typeof obj.name === 'string' ? obj.name.trim() : ''
    const score = asFiniteNumber(obj.score)
    if (name && score !== null) {
      out.push({ name, score, note: typeof obj.note === 'string' ? obj.note.trim() : '' })
    }
  }
  return out
}

function parseJsonPanelists(raw: unknown, warnings: CritiqueParserWarning[]): ExtractedPanelist[] {
  const list: { rawRole: string; entry: unknown }[] = []
  if (Array.isArray(raw)) {
    for (const item of raw) {
      if (item && typeof item === 'object') {
        const obj = item as Record<string, unknown>
        const roleVal = obj.role ?? obj.lane
        if (typeof roleVal === 'string') {
          list.push({ rawRole: roleVal, entry: item })
        }
      }
    }
  } else if (raw && typeof raw === 'object') {
    for (const [key, entry] of Object.entries(raw as Record<string, unknown>)) {
      list.push({ rawRole: key, entry })
    }
  }

  const panelists: ExtractedPanelist[] = []
  for (const { rawRole, entry } of list) {
    const role = normalizeCritiquePanelistRole(rawRole)
    if (!role) {
      warnings.push({ kind: 'unknown_role', position: 0 })
      continue
    }
    if (typeof entry === 'number') {
      panelists.push({ role, rawRole, score: entry, dims: [], mustFixes: [] })
      continue
    }
    if (!entry || typeof entry !== 'object') {
      continue
    }
    const obj = entry as Record<string, unknown>
    const score = asFiniteNumber(obj.score)
    if (score === null) {
      continue
    }
    const verdict = typeof obj.verdict === 'string' ? obj.verdict.trim() : undefined
    const fixes = [
      ...normalizeStringList(obj.mustFixes),
      ...normalizeStringList(obj.must_fixes),
      ...normalizeStringList(obj.findings)
    ]
    panelists.push({
      role,
      rawRole,
      score,
      ...(verdict ? { verdict } : {}),
      dims: normalizeDims(obj.dims ?? obj.dimensions),
      mustFixes: Array.from(new Set(fixes))
    })
  }
  return panelists
}

function parseJsonRoundObject(
  obj: Record<string, unknown>,
  defaultRound: number,
  warnings: CritiqueParserWarning[]
): ExtractedCritiqueRound | null {
  const panelists = parseJsonPanelists(obj.panelists ?? obj.lanes ?? obj.scores, warnings)
  if (panelists.length === 0) {
    return null
  }
  const roundNum = asFiniteNumber(obj.round)
  const composite = asFiniteNumber(obj.composite)
  const rawDecision = typeof obj.decision === 'string' ? obj.decision.toLowerCase().trim() : ''
  const decision: CritiqueRoundDecision | undefined =
    rawDecision === 'ship' ? 'ship' : rawDecision === 'continue' ? 'continue' : undefined
  const reason = typeof obj.reason === 'string' ? obj.reason.trim() : undefined
  const summary =
    typeof obj.summary === 'string'
      ? obj.summary.trim()
      : typeof obj.verdict === 'string'
        ? obj.verdict.trim()
        : undefined
  const shipRequested = obj.ship === true || decision === 'ship'
  return {
    round: roundNum && roundNum >= 1 ? Math.round(roundNum) : defaultRound,
    panelists,
    ...(composite !== null ? { statedComposite: composite } : {}),
    ...(decision ? { decision } : {}),
    ...(reason ? { reason } : {}),
    ...(summary ? { summary } : {}),
    ...(shipRequested ? { shipRequested: true } : {})
  }
}

/** Try extracting one or more critique rounds from fenced or raw JSON in agent output. */
export function extractCritiqueRoundsFromJson(
  rawText: string,
  defaultRound: number,
  warnings: CritiqueParserWarning[]
): ExtractedCritiqueRound[] {
  const candidates: string[] = []
  const fenceRe = /```(?:json|ceruden-critique|critique)?\s*([\s\S]*?)```/gi
  let match: RegExpExecArray | null
  while ((match = fenceRe.exec(rawText)) !== null) {
    const body = match[1]?.trim()
    if (body && (body.startsWith('{') || body.startsWith('['))) {
      candidates.push(body)
    }
  }
  const trimmed = rawText.trim()
  if (candidates.length === 0 && (trimmed.startsWith('{') || trimmed.startsWith('['))) {
    candidates.push(trimmed)
  }

  const rounds: ExtractedCritiqueRound[] = []
  for (const candidate of candidates) {
    try {
      const parsed: unknown = JSON.parse(candidate)
      const items = Array.isArray(parsed)
        ? parsed
        : parsed &&
            typeof parsed === 'object' &&
            Array.isArray((parsed as Record<string, unknown>).rounds)
          ? ((parsed as Record<string, unknown>).rounds as unknown[])
          : [parsed]
      for (let i = 0; i < items.length; i += 1) {
        const item = items[i]
        if (item && typeof item === 'object') {
          const round = parseJsonRoundObject(
            item as Record<string, unknown>,
            defaultRound + i,
            warnings
          )
          if (round) {
            rounds.push(round)
          }
        }
      }
    } catch {
      // Ignore incomplete JSON blocks while streaming.
    }
  }
  return rounds
}
