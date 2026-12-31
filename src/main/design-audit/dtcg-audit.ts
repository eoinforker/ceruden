// Adapted from can1357/oh-my-pi (MIT, see resources/licenses/oh-my-pi/LICENSE)
// and Ceruden design, hygiene, and open-weight runner modules.

import {
  detectTokenThemeScope,
  flattenDtcg,
  inferSemanticContrastPairs,
  resolveColorHexValue,
  type FlatToken
} from './dtcg-pairs'
import type { ContrastPair, DtcgAuditReport, DtcgContrastCheck, DtcgIssue } from './token-types'
import { ALIAS_RE, checkWcagContrast } from './wcag-contrast'

export function auditDtcgTokens(
  doc: Record<string, unknown>,
  options?: {
    readonly contrastPairs?: readonly ContrastPair[]
    readonly checkDuplicates?: boolean
    readonly autoContrast?: boolean
  }
): DtcgAuditReport {
  const tokens: FlatToken[] = []
  flattenDtcg(doc, [], undefined, tokens)
  const byPath = new Map(tokens.map((token) => [token.path, token]))
  const issues: DtcgIssue[] = []

  const resolveTokenValue = (
    tokenPath: string,
    seen = new Set<string>(),
    recordIssues = true
  ): unknown => {
    const token = byPath.get(tokenPath)
    if (!token) {
      return undefined
    }
    if (typeof token.value === 'string') {
      const match = ALIAS_RE.exec(token.value.trim())
      if (match) {
        const target = match[1]!
        if (seen.has(target)) {
          if (recordIssues) {
            issues.push({
              severity: 'error',
              code: 'alias_cycle',
              path: tokenPath,
              message: `Circular DTCG token alias referencing {${target}}`
            })
          }
          return undefined
        }
        if (!byPath.has(target)) {
          if (recordIssues) {
            issues.push({
              severity: 'error',
              code: 'broken_alias',
              path: tokenPath,
              message: `Broken DTCG token alias {${target}}`
            })
          }
          return undefined
        }
        const nextSeen = new Set(seen)
        nextSeen.add(tokenPath)
        return resolveTokenValue(target, nextSeen, recordIssues)
      }
    }
    return token.value
  }

  const seenPrimitives = new Map<string, string>()
  const resolvedColorMap = new Map<string, string>()

  for (const token of tokens) {
    const resolved = resolveTokenValue(token.path, new Set<string>(), true)
    const colorHex = resolveColorHexValue(resolved)
    if (token.type === 'color') {
      if (resolved !== undefined && colorHex === null) {
        issues.push({
          severity: 'error',
          code: 'invalid_hex',
          path: token.path,
          message: `Color token "${token.path}" has non-hex value "${String(resolved)}"`
        })
      } else if (colorHex) {
        resolvedColorMap.set(token.path, colorHex)
      }
    } else if (colorHex) {
      resolvedColorMap.set(token.path, colorHex)
    }
    if (
      options?.checkDuplicates !== false &&
      typeof token.value === 'string' &&
      !ALIAS_RE.test(token.value.trim()) &&
      token.type
    ) {
      const sig = `${token.type}:${token.value.toLowerCase()}`
      const existing = seenPrimitives.get(sig)
      if (existing) {
        issues.push({
          severity: 'warning',
          code: 'duplicate_value',
          path: token.path,
          message: `Duplicate ${token.type} primitive "${token.value}" (already defined at ${existing})`
        })
      } else {
        seenPrimitives.set(sig, token.path)
      }
    }
  }

  const contrastChecks: DtcgContrastCheck[] = []
  const checkedPairKeys = new Set<string>()

  const evaluateContrastPair = (pair: ContrastPair, inferred: boolean): void => {
    const fgRaw = byPath.has(pair.foreground)
      ? resolveTokenValue(pair.foreground, new Set<string>(), false)
      : pair.foreground
    const bgRaw = byPath.has(pair.background)
      ? resolveTokenValue(pair.background, new Set<string>(), false)
      : pair.background
    const fgHex = resolveColorHexValue(fgRaw) ?? (typeof fgRaw === 'string' ? fgRaw : null)
    const bgHex = resolveColorHexValue(bgRaw) ?? (typeof bgRaw === 'string' ? bgRaw : null)
    if (!fgHex || !bgHex) {
      return
    }

    const minRatio = pair.minRatio ?? 4.5
    const result = checkWcagContrast(fgHex, bgHex, minRatio)
    if (!result) {
      return
    }

    const pairKey = `${pair.foreground}::${pair.background}`
    checkedPairKeys.add(pairKey)

    const pass = result.ratio >= minRatio
    const label = pair.label ?? `${pair.foreground} on ${pair.background}`
    const fgDisplay = typeof fgRaw === 'string' ? fgRaw : result.foreground
    const bgDisplay = typeof bgRaw === 'string' ? bgRaw : result.background

    contrastChecks.push({
      label,
      foreground: fgDisplay,
      background: bgDisplay,
      ratio: result.ratio,
      pass,
      aaLarge: result.aaLarge,
      aaaNormal: result.aaaNormal,
      ...(!pass && result.suggestedFg ? { suggestedFg: result.suggestedFg } : {}),
      ...(inferred ? { inferred: true } : {})
    })
    if (!pass) {
      const suggestion = result.suggestedFg ? ` (suggested fg: ${result.suggestedFg})` : ''
      issues.push({
        severity: 'error',
        code: 'contrast_fail',
        path: label,
        message: `Contrast ${result.ratio}:1 falls below WCAG 2.2 AA (${minRatio}:1)${suggestion}`
      })
    }
  }

  for (const pair of options?.contrastPairs ?? []) {
    evaluateContrastPair(pair, false)
  }

  if (options?.autoContrast !== false) {
    const inferredPairs = inferSemanticContrastPairs(
      [...resolvedColorMap.keys()].map((tokenPath) => ({
        id: tokenPath,
        scope: detectTokenThemeScope(tokenPath)
      })),
      24
    )
    for (const pair of inferredPairs) {
      const key = `${pair.foreground}::${pair.background}`
      if (checkedPairKeys.has(key)) {
        continue
      }
      evaluateContrastPair(pair, true)
    }
  }

  return {
    tokenCount: tokens.length,
    valid: !issues.some((issue) => issue.severity === 'error'),
    issues,
    contrastChecks
  }
}
