// Adapted from can1357/oh-my-pi (MIT, see resources/licenses/oh-my-pi/LICENSE)
// and Ceruden design, hygiene, and open-weight runner modules.

import type { Dirent } from 'node:fs'
import * as fs from 'node:fs/promises'
import * as path from 'node:path'
import { scanWorkspaceDesignSignals, type WorkspaceDesignScan } from '../design-audit/design-engine'
import {
  HYGIENE_IGNORED_DIRS,
  HYGIENE_MAX_FILES,
  SECURITY_DISCLAIMER,
  type BrandIpAuditOptions,
  type BrandIpAuditResult,
  type BrandIpCheck,
  type BrandIpCheckStatus
} from './contracts'
import { CATEGORY_ORDER, CATEGORY_TITLES } from './hygiene-constants'
import {
  collectHygieneFiles,
  computeHygieneScore,
  discoverEntryHtmlFiles
} from './hygiene-discovery'
import { runLicenseHygieneChecks } from './hygiene-licenses'
import { runSecretsHygieneChecks } from './hygiene-secrets'
import { runWebAndTokenHygieneChecks } from './hygiene-web-checks'
import { resolveCanonical } from './scrub-and-guards'

export async function auditBrandIpHygiene(
  cwd: string,
  options?: BrandIpAuditOptions
): Promise<BrandIpAuditResult> {
  const resolvedCwd = path.resolve(cwd)
  const canonicalCwd = await resolveCanonical(resolvedCwd)
  const target = path.basename(resolvedCwd) || 'workspace'
  const includeTests = options?.includeTests === true
  const maxFiles =
    typeof options?.maxFiles === 'number' && Number.isFinite(options.maxFiles)
      ? Math.max(1, Math.min(HYGIENE_MAX_FILES, Math.floor(options.maxFiles)))
      : HYGIENE_MAX_FILES

  const rootEntries = await fs
    .readdir(resolvedCwd, { withFileTypes: true })
    .catch(() => [] as Dirent[])
  const rootNamesLower = new Map<string, string>()
  let visibleRootEntries = 0
  for (const entry of rootEntries) {
    if (!HYGIENE_IGNORED_DIRS.has(entry.name)) {
      visibleRootEntries += 1
    }
    if (entry.isFile()) {
      rootNamesLower.set(entry.name.toLowerCase(), entry.name)
    }
  }

  const [{ files, truncated }, htmlFiles, designScan] = await Promise.all([
    collectHygieneFiles(resolvedCwd, canonicalCwd, maxFiles),
    discoverEntryHtmlFiles(resolvedCwd, canonicalCwd),
    scanWorkspaceDesignSignals(resolvedCwd, { maxFiles: Math.min(maxFiles, 120) }).catch(
      (): WorkspaceDesignScan => ({
        scannedFiles: 0,
        cssTokens: {},
        rawHexDrift: [],
        tailwindArbitrary: [],
        missingAria: [],
        layoutRisks: [],
        placeholderCopy: [],
        contrastChecks: [],
        allFindings: [],
        baselineJury: { target, composite: 0, passed: false, blockers: [], lanes: [] }
      })
    )
  ])

  if (files.length === 0 && visibleRootEntries === 0 && designScan.scannedFiles === 0) {
    return {
      target,
      scannedFiles: 0,
      truncated: false,
      score: 0,
      checks: [],
      counts: { pass: 0, warn: 0, fail: 0 },
      note: 'No workspace files found to audit.'
    }
  }

  const [secretChecks, licenseChecks, webAndToken] = await Promise.all([
    runSecretsHygieneChecks({ resolvedCwd, canonicalCwd, files, rootNamesLower, includeTests }),
    runLicenseHygieneChecks(resolvedCwd, canonicalCwd, rootNamesLower),
    runWebAndTokenHygieneChecks(resolvedCwd, canonicalCwd, htmlFiles, designScan)
  ])

  const checks: BrandIpCheck[] = [...secretChecks, ...licenseChecks, ...webAndToken.checks]
  const counts = {
    pass: checks.filter((check) => check.status === 'pass').length,
    warn: checks.filter((check) => check.status === 'warn').length,
    fail: checks.filter((check) => check.status === 'fail').length
  }
  const score = computeHygieneScore(checks)
  const note = truncated
    ? `Scan reached the ${maxFiles}-file limit; score reflects the scanned subset. ${SECURITY_DISCLAIMER}`
    : SECURITY_DISCLAIMER

  return {
    target,
    scannedFiles: files.length,
    truncated,
    score,
    checks,
    counts,
    ...(webAndToken.designSignals ? { designSignals: webAndToken.designSignals } : {}),
    note
  }
}

const CHECK_STATUS_ORDER: Record<BrandIpCheckStatus, number> = {
  fail: 0,
  warn: 1,
  pass: 2
}

export function formatBrandIpAuditMarkdown(result: BrandIpAuditResult): string {
  const lines: string[] = [
    `# Brand & IP Hygiene Audit (${result.target})`,
    '',
    `- **Score:** ${result.score}/100`,
    `- **Scanned files:** ${result.scannedFiles}${result.truncated ? ' (capped)' : ''}`,
    `- **Checks:** ${result.counts.pass} pass, ${result.counts.warn} warn, ${result.counts.fail} fail`
  ]

  if (result.designSignals) {
    lines.push(
      `- **Brand tokens:** ${result.designSignals.cssTokenCount} CSS tokens, ${result.designSignals.rawHexDriftCount} raw color drift, Design Jury ${result.designSignals.baselineJuryComposite.toFixed(1)}/10 (${result.designSignals.scannedFiles} UI files)`
    )
  }
  if (result.note) {
    lines.push('', `> ${result.note}`)
  }
  if (result.checks.length === 0) {
    return lines.join('\n')
  }

  for (const category of CATEGORY_ORDER) {
    const catChecks = result.checks
      .filter((check) => check.category === category)
      .sort(
        (a, b) =>
          CHECK_STATUS_ORDER[a.status] - CHECK_STATUS_ORDER[b.status] || a.id.localeCompare(b.id)
      )
    if (catChecks.length === 0) {
      continue
    }
    lines.push('', `## ${CATEGORY_TITLES[category]}`, '')
    for (const check of catChecks) {
      lines.push(`- **[${check.status.toUpperCase()}] ${check.label}** — ${check.detail}`)
      if (check.remediation) {
        lines.push(`  - Remediation: ${check.remediation}`)
      }
    }
  }

  return lines.join('\n')
}
