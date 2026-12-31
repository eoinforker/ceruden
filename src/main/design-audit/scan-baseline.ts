// Adapted from can1357/oh-my-pi (MIT, see resources/licenses/oh-my-pi/LICENSE)
// and Ceruden design, hygiene, and open-weight runner modules.

import * as fs from 'node:fs/promises'
import * as path from 'node:path'
import { JURY_THRESHOLD } from './jury'
import { atomicWriteJson, serializedFileOp } from './state-store'
import type { DesignScanDiff, WorkspaceDesignScan } from './workspace-scan-types'

export function cerudenBaselinePath(cwd: string): string {
  return path.join(cwd, '.ceruden', 'baseline-scan.json')
}

/** Still read: earlier versions saved baselines here. */
export function legacyBaselinePaths(cwd: string): string[] {
  return ['.perient', '.voveo'].map((dir) => path.join(cwd, dir, 'baseline-scan.json'))
}

export async function saveScanBaseline(cwd: string, scan: WorkspaceDesignScan): Promise<string> {
  const filePath = cerudenBaselinePath(cwd)
  await serializedFileOp(filePath, () =>
    atomicWriteJson(filePath, {
      ...scan,
      savedAt: Date.now()
    })
  )
  return filePath
}

async function readBaselineText(cwd: string): Promise<string | null> {
  for (const candidate of [cerudenBaselinePath(cwd), ...legacyBaselinePaths(cwd)]) {
    try {
      return await fs.readFile(candidate, 'utf8')
    } catch (error) {
      const code = (error as NodeJS.ErrnoException | null)?.code
      if (code !== 'ENOENT' && code !== 'ENOTDIR') {
        return null
      }
    }
  }
  return null
}

export async function loadScanBaseline(
  cwd: string
): Promise<(WorkspaceDesignScan & { readonly savedAt?: number }) | null> {
  try {
    const raw = await readBaselineText(cwd)
    if (raw === null) {
      return null
    }
    const parsed = JSON.parse(raw) as unknown
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return null
    }
    const obj = parsed as Record<string, unknown>
    const candidate =
      obj.scan && typeof obj.scan === 'object' && !Array.isArray(obj.scan)
        ? (obj.scan as Record<string, unknown>)
        : obj
    if (
      typeof candidate.scannedFiles !== 'number' ||
      !candidate.baselineJury ||
      typeof candidate.baselineJury !== 'object' ||
      !Array.isArray(candidate.rawHexDrift) ||
      !Array.isArray(candidate.missingAria) ||
      !Array.isArray(candidate.placeholderCopy)
    ) {
      return null
    }
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the shape checks above cover every field callers index.
    const scan = candidate as unknown as WorkspaceDesignScan
    const savedAt = typeof obj.savedAt === 'number' ? obj.savedAt : undefined
    return {
      ...scan,
      tailwindArbitrary: Array.isArray(scan.tailwindArbitrary) ? scan.tailwindArbitrary : [],
      layoutRisks: Array.isArray(scan.layoutRisks) ? scan.layoutRisks : [],
      contrastChecks: Array.isArray(scan.contrastChecks) ? scan.contrastChecks : [],
      allFindings: Array.isArray(scan.allFindings) ? scan.allFindings : [],
      ...(savedAt !== undefined ? { savedAt } : {})
    }
  } catch {
    return null
  }
}

function formatSignedNumber(n: number, decimals = 0): string {
  const formatted = decimals > 0 ? Math.abs(n).toFixed(decimals) : String(Math.abs(n))
  if (n > 0) {
    return `+${formatted}`
  }
  if (n < 0) {
    return `-${formatted}`
  }
  return decimals > 0 ? (0).toFixed(decimals) : '0'
}

export function compareDesignScans(
  before: WorkspaceDesignScan,
  after: WorkspaceDesignScan
): DesignScanDiff {
  const scoreBefore = before.baselineJury.composite
  const scoreAfter = after.baselineJury.composite
  const scoreDelta = Math.round((scoreAfter - scoreBefore) * 100) / 100
  const hexDelta = after.rawHexDrift.length - before.rawHexDrift.length
  const a11yDelta = after.missingAria.length - before.missingAria.length
  const copyDelta = after.placeholderCopy.length - before.placeholderCopy.length
  const arbitraryDelta =
    (after.tailwindArbitrary?.length ?? 0) - (before.tailwindArbitrary?.length ?? 0)
  const layoutRiskDelta = (after.layoutRisks?.length ?? 0) - (before.layoutRisks?.length ?? 0)
  const blockerDelta = after.baselineJury.blockers.length - before.baselineJury.blockers.length

  const beforeLaneMap = new Map(before.baselineJury.lanes.map((l) => [l.lane, l.score]))
  const laneDeltas = after.baselineJury.lanes.map((l) => {
    const prev = beforeLaneMap.get(l.lane) ?? 0
    return {
      lane: l.lane,
      before: prev,
      after: l.score,
      delta: Math.round((l.score - prev) * 100) / 100
    }
  })

  const regressed =
    scoreDelta < 0 ||
    hexDelta > 0 ||
    a11yDelta > 0 ||
    copyDelta > 0 ||
    layoutRiskDelta > 0 ||
    blockerDelta > 0 ||
    (before.baselineJury.passed && !after.baselineJury.passed)

  const improved =
    !regressed &&
    (scoreDelta > 0 ||
      hexDelta < 0 ||
      a11yDelta < 0 ||
      copyDelta < 0 ||
      arbitraryDelta < 0 ||
      layoutRiskDelta < 0 ||
      blockerDelta < 0)

  const statusLabel = regressed ? 'REGRESSED' : improved ? 'IMPROVED' : 'UNCHANGED'
  const summary =
    statusLabel === 'UNCHANGED'
      ? `UNCHANGED: score ${scoreAfter.toFixed(2)}/10 (0 regressions, 0 deltas)`
      : `${statusLabel}: score ${formatSignedNumber(scoreDelta, 2)} (${scoreBefore.toFixed(2)} -> ${scoreAfter.toFixed(2)}), hex ${formatSignedNumber(hexDelta)}, a11y ${formatSignedNumber(a11yDelta)}, copy ${formatSignedNumber(copyDelta)}`

  return {
    scoreBefore,
    scoreAfter,
    scoreDelta,
    hexDelta,
    a11yDelta,
    copyDelta,
    arbitraryDelta,
    layoutRiskDelta,
    blockerDelta,
    regressed,
    improved,
    laneDeltas,
    summary
  }
}

export function formatDesignScanMarkdown(scan: WorkspaceDesignScan, title?: string): string {
  const heading = title ?? `Ceruden Design Jury — ${scan.baselineJury.target}`
  const verdict = scan.baselineJury.passed ? 'PASS' : 'BLOCKED'
  const lines: string[] = [
    `# ${heading}`,
    '',
    `- **Score**: ${scan.baselineJury.composite.toFixed(2)}/10 (**${verdict}**, threshold ${JURY_THRESHOLD.toFixed(1)})`,
    `- **Scanned**: ${scan.scannedFiles} UI file(s) · ${Object.keys(scan.cssTokens).length} CSS token(s)`,
    `- **Signals**: ${scan.rawHexDrift.length} raw color(s) · ${scan.tailwindArbitrary.length} Tailwind arbitrary escape(s) · ${scan.missingAria.length} a11y issue(s) · ${scan.layoutRisks.length} layout/typography risk(s) · ${scan.placeholderCopy.length} placeholder copy`,
    '',
    '## 5-Lane Scorecard',
    '',
    '| Lane | Weight | Score | Notes |',
    '| --- | ---: | ---: | --- |'
  ]
  for (const lane of scan.baselineJury.lanes) {
    const locSuffix =
      lane.locations && lane.locations.length > 0 ? ` (${lane.locations.join(', ')})` : ''
    lines.push(
      `| ${lane.lane} | ${(lane.weight * 100).toFixed(0)}% | ${lane.score.toFixed(1)}/10 | ${lane.notes}${locSuffix} |`
    )
  }
  if (scan.baselineJury.blockers.length > 0) {
    lines.push('', '## Blockers', '')
    for (const blocker of scan.baselineJury.blockers) {
      lines.push(`- ${blocker}`)
    }
  }
  const failingContrast = scan.contrastChecks.filter((c) => !c.pass)
  if (failingContrast.length > 0) {
    lines.push('', '## Contrast Failures (WCAG 2.2 AA)', '')
    for (const check of failingContrast.slice(0, 10)) {
      const fix = check.suggestedFg ? ` -> try \`${check.suggestedFg}\`` : ''
      lines.push(
        `- **${check.label}**: \`${check.foreground}\` on \`${check.background}\` = ${check.ratio}:1${fix}`
      )
    }
  }
  if (scan.allFindings.length > 0) {
    lines.push('', '## Top Findings (`file:line`)', '')
    for (const finding of scan.allFindings.slice(0, 20)) {
      const hint = finding.hint ? ` — ${finding.hint}` : ''
      lines.push(
        `- \`${finding.file}:${finding.line}\` [\`${finding.kind}\`] ${finding.snippet}${hint}`
      )
    }
    if (scan.allFindings.length > 20) {
      lines.push(`- … and ${scan.allFindings.length - 20} more`)
    }
  }
  return lines.join('\n')
}

export function formatDesignDiffMarkdown(diff: DesignScanDiff): string {
  const lines: string[] = [
    '# Ceruden Design Regression Diff',
    '',
    `**${diff.summary}**`,
    '',
    `- **Score**: ${diff.scoreBefore.toFixed(2)} -> ${diff.scoreAfter.toFixed(2)} (${formatSignedNumber(diff.scoreDelta, 2)})`,
    `- **Raw Color Drift**: ${formatSignedNumber(diff.hexDelta)}`,
    `- **A11y Issues**: ${formatSignedNumber(diff.a11yDelta)}`,
    `- **Placeholder Copy**: ${formatSignedNumber(diff.copyDelta)}`,
    `- **Tailwind Arbitrary Escapes**: ${formatSignedNumber(diff.arbitraryDelta)}`,
    `- **Layout / Micro-Text Risks**: ${formatSignedNumber(diff.layoutRiskDelta)}`,
    `- **Blockers**: ${formatSignedNumber(diff.blockerDelta)}`,
    '',
    '| Lane | Before | After | Delta |',
    '| --- | ---: | ---: | ---: |'
  ]
  for (const lane of diff.laneDeltas) {
    lines.push(
      `| ${lane.lane} | ${lane.before.toFixed(1)} | ${lane.after.toFixed(1)} | ${formatSignedNumber(lane.delta, 1)} |`
    )
  }
  return lines.join('\n')
}
