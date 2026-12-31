// Adapted from can1357/oh-my-pi (MIT, see resources/licenses/oh-my-pi/LICENSE)
// and Ceruden design, hygiene, and open-weight runner modules.

import type { WorkspaceFinding } from './workspace-scan-types'

export type JuryLaneScore = {
  readonly lane: 'designer' | 'critic' | 'brand' | 'accessibility' | 'copy'
  readonly weight: number
  readonly score: number
  readonly notes: string
  readonly locations?: string[]
}

export type JuryVerdict = {
  readonly target: string
  readonly composite: number
  readonly passed: boolean
  readonly blockers: string[]
  readonly lanes: JuryLaneScore[]
}

export const JURY_THRESHOLD = 8

function formatSampleLocations(findings: readonly WorkspaceFinding[], limit = 3): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  for (const finding of findings) {
    const loc = `${finding.file}:${finding.line}`
    if (seen.has(loc)) {
      continue
    }
    seen.add(loc)
    out.push(loc)
    if (out.length >= limit) {
      break
    }
  }
  return out
}

export function evaluateDesignJury(input: {
  readonly target: string
  readonly scannedFiles?: number
  readonly rawHexCount?: number
  readonly arbitraryEscapeCount?: number
  readonly contrastFailures?: number
  readonly missingAriaCount?: number
  readonly layoutRiskCount?: number
  readonly placeholderCopyCount?: number
  readonly chromeClutterCount?: number
  readonly findings?: readonly WorkspaceFinding[]
}): JuryVerdict {
  if (input.scannedFiles === 0) {
    const emptyLanes: JuryLaneScore[] = [
      { lane: 'designer', weight: 0.25, score: 0, notes: 'No UI files scanned.' },
      { lane: 'critic', weight: 0.2, score: 0, notes: 'No UI files scanned.' },
      { lane: 'brand', weight: 0.2, score: 0, notes: 'No UI files scanned.' },
      { lane: 'accessibility', weight: 0.2, score: 0, notes: 'No UI files scanned.' },
      { lane: 'copy', weight: 0.15, score: 0, notes: 'No UI files scanned.' }
    ]
    return {
      target: input.target,
      composite: 0,
      passed: false,
      blockers: ['No UI files found in target path — pass a UI directory or component file.'],
      lanes: emptyLanes
    }
  }

  const rawHex = Math.max(0, input.rawHexCount ?? 0)
  const arbitraryEscapes = Math.max(0, input.arbitraryEscapeCount ?? 0)
  const contrastFails = Math.max(0, input.contrastFailures ?? 0)
  const missingAria = Math.max(0, input.missingAriaCount ?? 0)
  const layoutRisks = Math.max(0, input.layoutRiskCount ?? 0)
  const placeholders = Math.max(0, input.placeholderCopyCount ?? 0)
  const clutter = Math.max(0, input.chromeClutterCount ?? 0)
  const findings = input.findings ?? []

  const colorFindings = findings.filter((f) => f.kind === 'raw_hex' || f.kind === 'raw_color')
  const arbitraryFindings = findings.filter((f) => f.kind === 'tailwind_arbitrary')
  const a11yFindings = findings.filter(
    (f) =>
      f.kind === 'missing_aria' ||
      f.kind === 'clickable_non_interactive' ||
      f.kind === 'outline_none'
  )
  const layoutFindings = findings.filter(
    (f) => f.kind === 'magic_z_index' || f.kind === 'micro_text'
  )
  const copyFindings = findings.filter((f) => f.kind === 'placeholder_copy')

  const designerLocs = formatSampleLocations([...layoutFindings, ...arbitraryFindings])
  const brandLocs = formatSampleLocations([...colorFindings, ...arbitraryFindings])
  const a11yLocs = formatSampleLocations(a11yFindings)
  const copyLocs = formatSampleLocations(copyFindings)

  const clamp10 = (value: number) => Math.max(0, Math.min(10, Math.round(value * 10) / 10))
  const lanes: JuryLaneScore[] = [
    {
      lane: 'designer',
      weight: 0.25,
      score: clamp10(
        9.4 - clutter * 0.7 - rawHex * 0.2 - layoutRisks * 0.5 - arbitraryEscapes * 0.15
      ),
      notes:
        clutter === 0 && layoutRisks === 0 && arbitraryEscapes === 0
          ? 'Clear surface hierarchy and spacing rhythm.'
          : [
              clutter > 0 ? `${clutter} chrome density issue(s)` : '',
              layoutRisks > 0 ? `${layoutRisks} z-index/micro-text risk(s)` : '',
              arbitraryEscapes > 0 ? `${arbitraryEscapes} arbitrary Tailwind escape(s)` : ''
            ]
              .filter(Boolean)
              .join(', '),
      ...(designerLocs.length > 0 ? { locations: designerLocs } : {})
    },
    {
      lane: 'critic',
      weight: 0.2,
      score: clamp10(9.2 - clutter * 0.8 - placeholders * 0.4 - layoutRisks * 0.4),
      notes:
        clutter === 0 && layoutRisks === 0
          ? 'Restrained chrome; user content stays focal.'
          : 'Trim competing chrome controls, magic z-index layers, or micro-text.',
      ...(designerLocs.length > 0 ? { locations: designerLocs } : {})
    },
    {
      lane: 'brand',
      weight: 0.2,
      score: clamp10(9.4 - rawHex * 0.5 - arbitraryEscapes * 0.2),
      notes:
        rawHex === 0 && arbitraryEscapes === 0
          ? 'Semantic tokens aligned with 0 raw color drift.'
          : `${rawHex} raw color(s)${arbitraryEscapes > 0 ? `, ${arbitraryEscapes} arbitrary escape(s)` : ''} outside tokens.`,
      ...(brandLocs.length > 0 ? { locations: brandLocs } : {})
    },
    {
      lane: 'accessibility',
      weight: 0.2,
      score: clamp10(9.6 - contrastFails * 2.2 - missingAria * 0.8),
      notes:
        contrastFails === 0 && missingAria === 0
          ? 'WCAG 2.2 AA contrast and ARIA/focus semantics clean.'
          : `${contrastFails} contrast failure(s), ${missingAria} a11y/ARIA gap(s).`,
      ...(a11yLocs.length > 0 ? { locations: a11yLocs } : {})
    },
    {
      lane: 'copy',
      weight: 0.15,
      score: clamp10(9.2 - placeholders * 1.1),
      notes:
        placeholders === 0
          ? 'Plain, concise interface copy.'
          : `${placeholders} placeholder/vague string(s).`,
      ...(copyLocs.length > 0 ? { locations: copyLocs } : {})
    }
  ]

  const composite =
    Math.round(lanes.reduce((sum, item) => sum + item.score * item.weight, 0) * 100) / 100
  const blockers: string[] = []

  const withLocs = (msg: string, locs: string[]) =>
    locs.length > 0 ? `${msg} (${locs.join(', ')})` : msg

  if (contrastFails > 0) {
    blockers.push(`${contrastFails} WCAG 2.2 AA contrast failure(s)`)
  }
  if (rawHex > 4) {
    blockers.push(withLocs(`${rawHex} hardcoded color values bypassing semantic tokens`, brandLocs))
  }
  if (missingAria > 2) {
    blockers.push(
      withLocs(`${missingAria} interactive/media elements with accessibility gaps`, a11yLocs)
    )
  }

  const criticalA11y = findings.filter(
    (f) => f.kind === 'clickable_non_interactive' || f.kind === 'outline_none'
  )
  if (criticalA11y.length > 0 && missingAria <= 2) {
    blockers.push(
      withLocs(
        `${criticalA11y.length} keyboard/focus accessibility bug(s)`,
        formatSampleLocations(criticalA11y)
      )
    )
  }
  if (layoutRisks > 2) {
    blockers.push(
      withLocs(
        `${layoutRisks} magic z-index / <11px micro-text issue(s)`,
        formatSampleLocations(layoutFindings)
      )
    )
  }

  return {
    target: input.target,
    composite,
    passed: composite >= JURY_THRESHOLD && blockers.length === 0,
    blockers,
    lanes
  }
}
