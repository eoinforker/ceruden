// Adapted from can1357/oh-my-pi (MIT, see resources/licenses/oh-my-pi/LICENSE)
// and Ceruden design, hygiene, and open-weight runner modules.

import {
  FORBIDDEN_KEYS,
  SAFE_SCAN_ID_RE,
  MAX_SECURITY_FINDINGS,
  type SecurityFinding
} from './contracts'
import {
  collectTagsAndCwe,
  makeFindingId,
  parseRule,
  readMessageText,
  sanitizeArtifactUri,
  stripFileSchemeToPosix,
  type ParsedRule
} from './sarif-fields'
import {
  mapConfidence,
  mapFindingStatus,
  mapSeverity,
  parseSecuritySeverityScore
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

export function parseSarifReport(raw: unknown, sourceLabel = 'sarif'): SecurityFinding[] {
  if (!isPlainRecord(raw)) {
    throw new Error('Invalid SARIF 2.1.0 report: expected a JSON object')
  }
  const version = ownString(raw, 'version')
  const runs = ownProp(raw, 'runs')
  if (version !== '2.1.0' || !Array.isArray(runs)) {
    throw new Error('Invalid SARIF 2.1.0 report: expected version "2.1.0" and a "runs" array')
  }

  const cleanSource = scrubSecurityLine(sourceLabel, 200) || 'sarif'
  const findings: SecurityFinding[] = []
  let findingIndex = 0

  for (const rawRun of runs) {
    if (findings.length >= MAX_SECURITY_FINDINGS) {
      break
    }
    if (!isPlainRecord(rawRun)) {
      continue
    }

    const tool = ownRecord(rawRun, 'tool')
    const driver = tool ? ownRecord(tool, 'driver') : undefined
    const toolNameRaw = driver ? ownString(driver, 'name') : undefined
    const toolVersionRaw = driver ? ownString(driver, 'version') : undefined
    const toolName = toolNameRaw ? scrubSecurityLine(toolNameRaw, 100) || undefined : undefined
    const toolVersion = toolVersionRaw
      ? scrubSecurityLine(toolVersionRaw, 40) || undefined
      : undefined

    const rulesById = new Map<string, ParsedRule>()
    const rulesByIndex: (ParsedRule | null)[] = []
    const rawRules = driver ? ownProp(driver, 'rules') : undefined
    if (Array.isArray(rawRules)) {
      for (const rawRule of rawRules) {
        const parsed = parseRule(rawRule)
        rulesByIndex.push(parsed)
        if (parsed && !rulesById.has(parsed.id)) {
          rulesById.set(parsed.id, parsed)
        }
      }
    }

    const baseUris: string[] = []
    const rawBaseIds = ownRecord(rawRun, 'originalUriBaseIds')
    if (rawBaseIds) {
      for (const key of Object.keys(rawBaseIds)) {
        if (FORBIDDEN_KEYS.has(key)) {
          continue
        }
        const entry = ownRecord(rawBaseIds, key)
        const uri = entry ? ownString(entry, 'uri') : undefined
        if (uri) {
          baseUris.push(stripFileSchemeToPosix(uri))
        }
      }
    }

    const rawResults = ownProp(rawRun, 'results')
    if (!Array.isArray(rawResults)) {
      continue
    }

    for (const rawResult of rawResults) {
      if (findings.length >= MAX_SECURITY_FINDINGS) {
        break
      }
      if (!isPlainRecord(rawResult)) {
        continue
      }

      const ruleRef = ownRecord(rawResult, 'rule')
      const rawRuleIndex =
        ownProp(rawResult, 'ruleIndex') ?? (ruleRef ? ownProp(ruleRef, 'index') : undefined)
      const indexedRule =
        typeof rawRuleIndex === 'number' && Number.isInteger(rawRuleIndex) && rawRuleIndex >= 0
          ? (rulesByIndex[rawRuleIndex] ?? undefined)
          : undefined
      const rawRuleId =
        ownString(rawResult, 'ruleId') ?? (ruleRef ? ownString(ruleRef, 'id') : undefined)
      const rule =
        (rawRuleId && !FORBIDDEN_KEYS.has(rawRuleId) ? rulesById.get(rawRuleId) : undefined) ??
        indexedRule

      const ruleId =
        scrubSecurityLine(rawRuleId ?? rule?.id ?? 'sarif.unknown', 160) || 'sarif.unknown'
      const props = ownRecord(rawResult, 'properties')

      const score =
        (props ? parseSecuritySeverityScore(ownProp(props, 'security-severity')) : undefined) ??
        rule?.securitySeverityScore
      const level = ownString(rawResult, 'level') ?? rule?.defaultLevel
      const severity = mapSeverity(score, level)
      const confidence = mapConfidence(
        props ? ownProp(props, 'confidence') : undefined,
        rule?.confidence ?? rule?.precision
      )
      const status = mapFindingStatus(
        props ? ownProp(props, 'validation') : undefined,
        props ? ownProp(props, 'status') : undefined
      )

      let file = 'unknown'
      let startLine: number | undefined
      let endLine: number | undefined
      const rawLocations = ownProp(rawResult, 'locations')
      if (
        Array.isArray(rawLocations) &&
        rawLocations.length > 0 &&
        isPlainRecord(rawLocations[0])
      ) {
        const physical = ownRecord(rawLocations[0], 'physicalLocation')
        const artifact = physical ? ownRecord(physical, 'artifactLocation') : undefined
        const region = physical ? ownRecord(physical, 'region') : undefined
        if (artifact) {
          file = sanitizeArtifactUri(ownProp(artifact, 'uri'), baseUris)
        }
        if (region) {
          startLine = ownPositiveInt(region, 'startLine')
          const parsedEnd = ownPositiveInt(region, 'endLine')
          if (parsedEnd !== undefined && (startLine === undefined || parsedEnd >= startLine)) {
            endLine = parsedEnd
          }
        }
      }

      const messageText = readMessageText(ownRecord(rawResult, 'message'))
      const title = scrubSecurityLine(rule?.shortDescription ?? rule?.name ?? ruleId, 200) || ruleId
      const summary =
        scrubSecurityBlock(
          messageText ?? rule?.fullDescription ?? rule?.shortDescription ?? title,
          2000
        ) || title

      let fixDescription: string | undefined
      const rawFixes = ownProp(rawResult, 'fixes')
      if (Array.isArray(rawFixes) && rawFixes.length > 0 && isPlainRecord(rawFixes[0])) {
        fixDescription = readMessageText(ownRecord(rawFixes[0], 'description'))
      }
      const rawRemediation =
        (props ? ownString(props, 'remediation') : undefined) ??
        rule?.remediation ??
        rule?.help ??
        fixDescription
      const remediation = rawRemediation
        ? scrubSecurityBlock(rawRemediation, 2000) || undefined
        : undefined

      const rawCategory = (props ? ownString(props, 'category') : undefined) ?? rule?.category
      const cleanCategory = rawCategory ? scrubSecurityLine(rawCategory, 80) : ''
      const category = cleanCategory && cleanCategory !== '[redacted]' ? cleanCategory : undefined

      const { tags, cwe } = collectTagsAndCwe([
        rule?.tags,
        props ? ownProp(props, 'tags') : undefined
      ])
      const rawFindingId = props ? ownString(props, 'findingId') : undefined
      const id =
        rawFindingId && SAFE_SCAN_ID_RE.test(rawFindingId)
          ? rawFindingId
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
  }

  return findings
}
