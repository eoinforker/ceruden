import {
  normalizeCritiquePanelistRole,
  type ExtractedCritiqueRound,
  type ExtractedPanelist
} from './critique-json-extract'

const LANE_LINE_RE =
  /^(?:#{1,4}\s*|\d+\.\s*|[-*]\s*)?\*{0,2}(Designer|Design|Visual|UX|Critic|Engineer|Engineering|Brand|Product|Accessibility|A11y|Copy|Content)\*{0,2}(?:\s*\([^)]*\))?\s*(?:[:—–-]\s*|\s+)(\d+(?:\.\d+)?)\s*(?:\/\s*\d+(?:\.\d+)?)?(?:\s*[:—–-]\s*(.*))?$/i

const DIM_LINE_RE =
  /^[-*]\s*\*{0,2}([A-Za-z][A-Za-z0-9\s/-]{1,28})\*{0,2}\s*[:—–-]\s*(\d+(?:\.\d+)?)\s*(?:\/\s*\d+(?:\.\d+)?)?(?:\s*[:—–-]\s*(.*))?$/

/** Extract structured critique rounds from Markdown agent replies. */
export function extractCritiqueRoundsFromMarkdown(
  rawText: string,
  defaultRound: number
): ExtractedCritiqueRound[] {
  const lines = rawText.split(/\r?\n/)
  const rounds: ExtractedCritiqueRound[] = []
  let current: ExtractedCritiqueRound = { round: defaultRound, panelists: [] }
  let activePanelist: ExtractedPanelist | null = null

  const commitCurrent = (): void => {
    if (current.panelists.length > 0) {
      rounds.push(current)
    }
  }

  for (const rawLine of lines) {
    const line = rawLine.trim()
    if (!line) {
      continue
    }
    const roundMatch = line.match(/^#{1,4}\s*Round\s+(\d+)\b/i)
    if (roundMatch) {
      commitCurrent()
      current = { round: Math.max(1, Number(roundMatch[1])), panelists: [] }
      activePanelist = null
      continue
    }

    const compositeMatch = line.match(
      /^(?:[-*]\s*)?\*{0,2}(?:Weighted\s+)?Composite(?:\s+Score)?\*{0,2}\s*[:—–-]\s*(\d+(?:\.\d+)?)/i
    )
    if (compositeMatch) {
      current.statedComposite = Number(compositeMatch[1])
      activePanelist = null
      continue
    }

    const verdictMatch = line.match(
      /^(?:[-*]\s*)?\*{0,2}(?:Round\s+)?(?:Decision|Verdict|Consensus)\*{0,2}\s*[:—–-]\s*(.+)$/i
    )
    if (verdictMatch) {
      const rest = verdictMatch[1].trim()
      const lower = rest.toLowerCase()
      if (/\bship\b|\bpass\b|\bready\b/.test(lower)) {
        current.decision = 'ship'
        current.shipRequested = true
      } else if (/\bcontinue\b|\brevise\b|\biterate\b|\bfix\b/.test(lower)) {
        current.decision = 'continue'
      }
      current.summary = rest
      current.reason = rest
      activePanelist = null
      continue
    }

    const laneMatch = line.match(LANE_LINE_RE)
    if (laneMatch) {
      const role = normalizeCritiquePanelistRole(laneMatch[1])
      const score = Number(laneMatch[2])
      if (role && Number.isFinite(score)) {
        const verdict = laneMatch[3]?.trim() || undefined
        const entry: ExtractedPanelist = {
          role,
          rawRole: laneMatch[1],
          score,
          ...(verdict ? { verdict } : {}),
          dims: [],
          mustFixes: []
        }
        current.panelists = [...current.panelists.filter((item) => item.role !== role), entry]
        activePanelist = entry
      }
      continue
    }

    if (activePanelist && /^[-*]\s+/.test(line)) {
      const fixMatch = line.match(
        /^[-*]\s*(?:\*{0,2}(?:Must[- ]?fix|Fix|Finding|Issue)\*{0,2}\s*[:—–-]\s*)(.+)$/i
      )
      if (fixMatch) {
        const text = fixMatch[1].trim()
        if (text && !activePanelist.mustFixes.includes(text)) {
          activePanelist.mustFixes.push(text)
        }
        continue
      }
      const dimMatch = line.match(DIM_LINE_RE)
      if (dimMatch) {
        const dimScore = Number(dimMatch[2])
        if (Number.isFinite(dimScore)) {
          activePanelist.dims.push({
            name: dimMatch[1].trim(),
            score: dimScore,
            note: dimMatch[3]?.trim() ?? ''
          })
          continue
        }
      }
      const plain = line.replace(/^[-*]\s+/, '').trim()
      if (plain.length >= 6 && !activePanelist.mustFixes.includes(plain)) {
        activePanelist.mustFixes.push(plain)
      }
    }
  }

  commitCurrent()
  return rounds
}
