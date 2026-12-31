// Adapted from can1357/oh-my-pi (MIT, see resources/licenses/oh-my-pi/LICENSE)
// and Ceruden design, hygiene, and open-weight runner modules.

import {
  FORBIDDEN_KEYS,
  SAFE_SCAN_ID_RE,
  MAX_SECURITY_FINDINGS,
  type SecurityFinding
} from './contracts'
import { collectTagsAndCwe, makeFindingId, sanitizeArtifactUri } from './sarif-fields'
import {
  CONFIDENCE_RANK,
  mapConfidence,
  mapFindingStatus,
  mapStoreSeverity,
  parseSecuritySeverityScore,
  SEVERITY_RANK,
  STATUS_RANK,
  toSarifLevel
} from './sarif-levels'
import {
  isPlainRecord,
  ownPositiveInt,
  ownProp,
  ownRecord,
  ownString,
  scrubSecurityBlock,
  scrubSecurityLine
} from './scrub-and-guards'

export function parseOmpStoreFindings(raw: unknown, sourceLabel: string): SecurityFinding[] | null {
  if (!Array.isArray(raw)) {
    return null
  }
  const cleanSource = scrubSecurityLine(sourceLabel, 200) || 'security://store'
  const findings: SecurityFinding[] = []
  let findingIndex = 0

  for (const item of raw) {
    if (findings.length >= MAX_SECURITY_FINDINGS) {
      break
    }
    if (!isPlainRecord(item)) {
      continue
    }

    const rawRuleId = ownString(item, 'ruleId')
    const ruleId = scrubSecurityLine(rawRuleId ?? 'omp.unknown', 160) || 'omp.unknown'

    const sevObj = ownRecord(item, 'severity')
    const score = sevObj ? parseSecuritySeverityScore(ownProp(sevObj, 'score')) : undefined
    const severity = mapStoreSeverity(
      sevObj ? ownProp(sevObj, 'level') : ownProp(item, 'severity'),
      score
    )

    const confObj = ownRecord(item, 'confidence')
    const confidence = mapConfidence(
      confObj ? ownProp(confObj, 'level') : ownProp(item, 'confidence')
    )

    const valObj = ownRecord(item, 'validation')
    const dispObj = ownRecord(item, 'disposition')
    const status = mapFindingStatus(
      valObj ? ownProp(valObj, 'status') : ownProp(item, 'validation'),
      ownProp(item, 'status') ?? (dispObj ? ownProp(dispObj, 'status') : undefined)
    )

    let file = 'unknown'
    let startLine: number | undefined
    let endLine: number | undefined
    const occurrences = ownProp(item, 'occurrences')
    if (Array.isArray(occurrences) && occurrences.length > 0 && isPlainRecord(occurrences[0])) {
      const locs = ownProp(occurrences[0], 'locations')
      if (Array.isArray(locs) && locs.length > 0 && isPlainRecord(locs[0])) {
        file = sanitizeArtifactUri(ownProp(locs[0], 'path'))
        startLine = ownPositiveInt(locs[0], 'startLine')
        const parsedEnd = ownPositiveInt(locs[0], 'endLine')
        if (parsedEnd !== undefined && (startLine === undefined || parsedEnd >= startLine)) {
          endLine = parsedEnd
        }
      }
    }

    const title = scrubSecurityLine(ownString(item, 'title') ?? ruleId, 200) || ruleId
    const summary = scrubSecurityBlock(ownString(item, 'summary') ?? title, 2000) || title
    const rawRemediation = ownString(item, 'remediation')
    const remediation = rawRemediation
      ? scrubSecurityBlock(rawRemediation, 2000) || undefined
      : undefined

    const taxonomy = ownRecord(item, 'taxonomy')
    const rawCategory = taxonomy ? ownString(taxonomy, 'category') : undefined
    const cleanCategory = rawCategory ? scrubSecurityLine(rawCategory, 80) : ''
    const category = cleanCategory && cleanCategory !== '[redacted]' ? cleanCategory : undefined
    const { tags, cwe } = collectTagsAndCwe(
      [taxonomy ? ownProp(taxonomy, 'tags') : undefined],
      [taxonomy ? ownProp(taxonomy, 'cwe') : undefined]
    )

    const provenance = ownRecord(item, 'provenance')
    const producer = provenance ? ownRecord(provenance, 'producer') : undefined
    const toolNameRaw = producer ? ownString(producer, 'name') : undefined
    const toolVersionRaw = producer ? ownString(producer, 'version') : undefined
    const toolName = toolNameRaw ? scrubSecurityLine(toolNameRaw, 100) || undefined : undefined
    const toolVersion = toolVersionRaw
      ? scrubSecurityLine(toolVersionRaw, 40) || undefined
      : undefined

    const rawId = ownString(item, 'id')
    const id =
      rawId && SAFE_SCAN_ID_RE.test(rawId)
        ? rawId
        : makeFindingId(cleanSource, ruleId, file, startLine, findingIndex)

    findings.push({
      id,
      ruleId,
      title,
      summary,
      severity,
      ...(score !== undefined ? { securitySeverityScore: score } : {}),
      confidence,
      status,
      file,
      ...(startLine !== undefined ? { startLine } : {}),
      ...(endLine !== undefined ? { endLine } : {}),
      ...(remediation !== undefined ? { remediation } : {}),
      ...(toolName !== undefined ? { toolName } : {}),
      ...(toolVersion !== undefined ? { toolVersion } : {}),
      ...(category !== undefined ? { category } : {}),
      tags,
      cwe,
      source: cleanSource
    })
    findingIndex += 1
  }

  return findings
}

export function buildNormalizedSarifDocument(
  findings: readonly SecurityFinding[]
): Record<string, unknown> {
  const groups = new Map<string, { name: string; version?: string; findings: SecurityFinding[] }>()
  for (const finding of findings) {
    const name = finding.toolName || 'ceruden-security-hygiene'
    const version = finding.toolVersion
    const key = `${name}\0${version ?? ''}`
    let group = groups.get(key)
    if (!group) {
      group = { name, ...(version ? { version } : {}), findings: [] }
      groups.set(key, group)
    }
    group.findings.push(finding)
  }

  if (groups.size === 0) {
    groups.set('ceruden-security-hygiene\0', { name: 'ceruden-security-hygiene', findings: [] })
  }

  const runs = [...groups.values()].map((group) => {
    const rulesById = new Map<string, SecurityFinding>()
    for (const finding of group.findings) {
      if (!rulesById.has(finding.ruleId)) {
        rulesById.set(finding.ruleId, finding)
      }
    }
    const rules = [...rulesById.values()].map((finding) => {
      const ruleProps: Record<string, unknown> = {
        tags: [...finding.tags]
      }
      if (finding.securitySeverityScore !== undefined) {
        ruleProps['security-severity'] = String(finding.securitySeverityScore)
      }
      return {
        id: finding.ruleId,
        name: finding.ruleId,
        shortDescription: { text: finding.title },
        ...(finding.remediation ? { help: { text: finding.remediation } } : {}),
        properties: ruleProps
      }
    })

    const results = group.findings.map((finding) => {
      const resultProps: Record<string, unknown> = {
        findingId: finding.id,
        confidence: finding.confidence,
        status: finding.status
      }
      if (finding.category !== undefined) {
        resultProps.category = finding.category
      }
      if (finding.securitySeverityScore !== undefined) {
        resultProps['security-severity'] = String(finding.securitySeverityScore)
      }
      if (finding.remediation !== undefined) {
        resultProps.remediation = finding.remediation
      }
      if (finding.tags.length > 0) {
        resultProps.tags = [...finding.tags]
      }

      const region =
        finding.startLine !== undefined
          ? {
              startLine: finding.startLine,
              ...(finding.endLine !== undefined ? { endLine: finding.endLine } : {})
            }
          : undefined

      return {
        ruleId: finding.ruleId,
        level: toSarifLevel(finding.severity),
        message: { text: finding.summary },
        locations: [
          {
            physicalLocation: {
              artifactLocation: { uri: finding.file, uriBaseId: '%SRCROOT%' },
              ...(region ? { region } : {})
            }
          }
        ],
        properties: resultProps
      }
    })

    return {
      tool: {
        driver: {
          name: group.name,
          ...(group.version ? { version: group.version } : {}),
          rules
        }
      },
      results
    }
  })

  return {
    $schema: 'https://json.schemastore.org/sarif-2.1.0.json',
    version: '2.1.0',
    runs
  }
}

export function compareFindingPriority(a: SecurityFinding, b: SecurityFinding): number {
  return (
    SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity] ||
    CONFIDENCE_RANK[a.confidence] - CONFIDENCE_RANK[b.confidence] ||
    STATUS_RANK[a.status] - STATUS_RANK[b.status] ||
    a.file.localeCompare(b.file) ||
    (a.startLine ?? 0) - (b.startLine ?? 0) ||
    a.ruleId.localeCompare(b.ruleId)
  )
}

export function shouldReplaceDuplicate(
  existing: SecurityFinding,
  candidate: SecurityFinding
): boolean {
  const sevDiff = SEVERITY_RANK[candidate.severity] - SEVERITY_RANK[existing.severity]
  if (sevDiff !== 0) {
    return sevDiff < 0
  }
  const confDiff = CONFIDENCE_RANK[candidate.confidence] - CONFIDENCE_RANK[existing.confidence]
  if (confDiff !== 0) {
    return confDiff < 0
  }
  const statusDiff = STATUS_RANK[candidate.status] - STATUS_RANK[existing.status]
  if (statusDiff !== 0) {
    return statusDiff < 0
  }
  return !existing.remediation && Boolean(candidate.remediation)
}

export function deduplicateAndSortFindings(
  findings: readonly SecurityFinding[]
): SecurityFinding[] {
  const byKey = new Map<string, SecurityFinding>()
  for (const finding of findings) {
    const key = `${finding.ruleId}\0${finding.file}\0${finding.startLine ?? 0}`
    const existing = byKey.get(key)
    if (!existing || shouldReplaceDuplicate(existing, finding)) {
      byKey.set(key, finding)
    }
  }
  return [...byKey.values()].sort(compareFindingPriority).slice(0, MAX_SECURITY_FINDINGS)
}

export function parseJsonSafe(text: string): unknown {
  try {
    return JSON.parse(text, (key, value) =>
      FORBIDDEN_KEYS.has(key) ? undefined : value
    ) as unknown
  } catch {
    return undefined
  }
}
