// Adapted from can1357/oh-my-pi (MIT, see resources/licenses/oh-my-pi/LICENSE)
// and Ceruden design, hygiene, and open-weight runner modules.

import type { SecurityFinding, SecurityLoadResult, SecuritySummary } from './contracts'

export function summarizeSecurityFindings(findings: readonly SecurityFinding[]): SecuritySummary {
  let critical = 0
  let high = 0
  let medium = 0
  let low = 0
  let info = 0
  let confirmed = 0
  let hypothesis = 0
  let open = 0
  const sourceSet = new Set<string>()

  for (const finding of findings) {
    switch (finding.severity) {
      case 'critical':
        critical += 1
        break
      case 'high':
        high += 1
        break
      case 'medium':
        medium += 1
        break
      case 'low':
        low += 1
        break
      case 'info':
        info += 1
        break
    }
    switch (finding.status) {
      case 'confirmed':
        confirmed += 1
        break
      case 'hypothesis':
        hypothesis += 1
        break
      case 'open':
        open += 1
        break
    }
    if (finding.source) {
      sourceSet.add(finding.source)
    }
  }

  return {
    total: findings.length,
    bySeverity: { critical, high, medium, low, info },
    byStatus: { confirmed, hypothesis, open },
    sources: [...sourceSet].sort()
  }
}

function escapeMarkdownInline(text: string): string {
  return text
    .replace(/\r?\n|\r/g, ' ')
    .replace(/`/g, '\\`')
    .trim()
}

function escapeMarkdownCell(text: string): string {
  return escapeMarkdownInline(text).replace(/\|/g, '\\|')
}

function formatMarkdownCode(text: string, inTable: boolean): string {
  const flat = text.replace(/\r?\n|\r/g, ' ').trim()
  const safe = inTable ? flat.replace(/\|/g, '\\|') : flat
  let maxRun = 0
  let cur = 0
  for (let i = 0; i < safe.length; i += 1) {
    cur = safe[i] === '`' ? cur + 1 : 0
    if (cur > maxRun) {
      maxRun = cur
    }
  }
  const ticks = '`'.repeat(maxRun + 1)
  const pad = maxRun > 0 && (safe.startsWith('`') || safe.endsWith('`')) ? ' ' : ''
  return `${ticks}${pad}${safe}${pad}${ticks}`
}

export function formatSecurityFindingsMarkdown(result: SecurityLoadResult): string {
  const { findings, summary, sources, disclaimer } = result
  const lines: string[] = [
    '# Security Findings',
    '',
    `> ${escapeMarkdownInline(disclaimer)}`,
    '',
    `- **Total:** ${summary.total} (critical: ${summary.bySeverity.critical}, high: ${summary.bySeverity.high}, medium: ${summary.bySeverity.medium}, low: ${summary.bySeverity.low}, info: ${summary.bySeverity.info})`,
    `- **Status:** confirmed: ${summary.byStatus.confirmed}, hypothesis: ${summary.byStatus.hypothesis}, open: ${summary.byStatus.open}`,
    `- **Sources (${sources.length}):** ${sources.length > 0 ? sources.map((s) => formatMarkdownCode(s, false)).join(', ') : 'none'}`,
    ''
  ]

  if (findings.length === 0) {
    lines.push('No security findings loaded.')
    return lines.join('\n')
  }

  lines.push('| Severity | Status | Confidence | Rule | Location | Title |')
  lines.push('| --- | --- | --- | --- | --- | --- |')
  for (const finding of findings) {
    const loc =
      finding.startLine !== undefined
        ? finding.endLine && finding.endLine !== finding.startLine
          ? `${finding.file}:${finding.startLine}-${finding.endLine}`
          : `${finding.file}:${finding.startLine}`
        : finding.file
    lines.push(
      `| ${finding.severity.toUpperCase()} | ${finding.status} | ${finding.confidence} | ${formatMarkdownCode(finding.ruleId, true)} | ${formatMarkdownCode(loc, true)} | ${escapeMarkdownCell(finding.title)} |`
    )
  }

  lines.push('', '## Details', '')
  for (const finding of findings) {
    const loc =
      finding.startLine !== undefined ? `${finding.file}:${finding.startLine}` : finding.file
    const cweSuffix =
      finding.cwe.length > 0 ? ` (${finding.cwe.map(escapeMarkdownInline).join(', ')})` : ''
    lines.push(
      `- **[${finding.severity.toUpperCase()}] ${escapeMarkdownInline(finding.title)}** — ${formatMarkdownCode(finding.ruleId, false)}${cweSuffix} at ${formatMarkdownCode(loc, false)} (${finding.status}, ${finding.confidence} confidence, source: ${formatMarkdownCode(finding.source, false)})`
    )
    if (finding.summary && finding.summary !== finding.title) {
      lines.push(`  - Summary: ${escapeMarkdownInline(finding.summary)}`)
    }
    if (finding.remediation) {
      lines.push(`  - Remediation: ${escapeMarkdownInline(finding.remediation)}`)
    }
  }

  return lines.join('\n')
}
