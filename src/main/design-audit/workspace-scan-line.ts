// Adapted from can1357/oh-my-pi (MIT, see resources/licenses/oh-my-pi/LICENSE)
// and Ceruden design, hygiene, and open-weight runner modules.

import { extractOpeningTag, isNonColorHexContext } from './workspace-scan-files'
import {
  CLICK_HANDLER_RE,
  CSS_MAGIC_Z_RE,
  CSS_MICRO_TEXT_RE,
  CSS_OUTLINE_NONE_RE,
  PLACEHOLDER_COPY_RE,
  RAW_HEX_RE,
  RAW_RGB_HSL_RE,
  TW_ARBITRARY_COLOR_RE,
  TW_ARBITRARY_SPACING_RE,
  TW_MAGIC_Z_RE,
  TW_MICRO_TEXT_RE,
  TW_OUTLINE_NONE_RE,
  type WorkspaceFinding
} from './workspace-scan-types'

export type WorkspaceScanBuckets = {
  readonly rawHexDrift: WorkspaceFinding[]
  readonly tailwindArbitrary: WorkspaceFinding[]
  readonly missingAria: WorkspaceFinding[]
  readonly layoutRisks: WorkspaceFinding[]
  readonly placeholderCopy: WorkspaceFinding[]
}

export type LineScanContext = {
  readonly rel: string
  readonly isStylesheet: boolean
  readonly lines: readonly string[]
  readonly index: number
  readonly lineText: string
  readonly trimmed: string
  readonly isTokenDefLine: boolean
}

export function scanColorAndSpacingDrift(
  ctx: LineScanContext,
  buckets: WorkspaceScanBuckets
): void {
  if (ctx.isTokenDefLine) {
    return
  }
  const lineNum = ctx.index + 1
  const twColorMatch = TW_ARBITRARY_COLOR_RE.exec(ctx.lineText)
  const twSpacingMatch = TW_ARBITRARY_SPACING_RE.exec(ctx.lineText)

  if (buckets.tailwindArbitrary.length < 40 && twColorMatch) {
    buckets.tailwindArbitrary.push({
      kind: 'tailwind_arbitrary',
      severity: 'warning',
      file: ctx.rel,
      line: lineNum,
      snippet: `${twColorMatch[0]} in ${ctx.trimmed.slice(0, 72)}`,
      hint: 'Replace arbitrary Tailwind color with a semantic design token.'
    })
  }
  if (buckets.tailwindArbitrary.length < 40 && twSpacingMatch) {
    buckets.tailwindArbitrary.push({
      kind: 'tailwind_arbitrary',
      severity: 'warning',
      file: ctx.rel,
      line: lineNum,
      snippet: `${twSpacingMatch[0]} in ${ctx.trimmed.slice(0, 72)}`,
      hint: 'Replace arbitrary Tailwind spacing/size with a design scale step.'
    })
  }

  if (buckets.rawHexDrift.length >= 40) {
    return
  }
  RAW_HEX_RE.lastIndex = 0
  let firstRealHex: string | null = null
  for (const hexMatch of ctx.lineText.matchAll(RAW_HEX_RE)) {
    if (!isNonColorHexContext(ctx.lineText, hexMatch.index ?? 0)) {
      firstRealHex = hexMatch[0]
      break
    }
  }
  if (firstRealHex) {
    buckets.rawHexDrift.push({
      kind: 'raw_hex',
      severity: 'warning',
      file: ctx.rel,
      line: lineNum,
      snippet: `${firstRealHex} in ${ctx.trimmed.slice(0, 72)}`,
      hint: 'Use a semantic CSS variable or DTCG color token instead of hardcoded hex.'
    })
    return
  }
  const rawColorMatch = RAW_RGB_HSL_RE.exec(ctx.lineText)
  if (rawColorMatch) {
    buckets.rawHexDrift.push({
      kind: 'raw_color',
      severity: 'warning',
      file: ctx.rel,
      line: lineNum,
      snippet: `${rawColorMatch[0]}...) in ${ctx.trimmed.slice(0, 72)}`,
      hint: 'Replace hardcoded rgb()/hsl() color with a semantic color token.'
    })
  }
}

export function scanAccessibilityLine(ctx: LineScanContext, missingAria: WorkspaceFinding[]): void {
  const lineNum = ctx.index + 1
  if (missingAria.length < 30 && !ctx.isStylesheet) {
    const imgIdx = ctx.lineText.search(/<img\b/i)
    if (imgIdx !== -1) {
      const { tagText } = extractOpeningTag(ctx.lines, ctx.index, imgIdx)
      if (!/\balt\s*=/.test(tagText)) {
        missingAria.push({
          kind: 'missing_aria',
          severity: 'error',
          file: ctx.rel,
          line: lineNum,
          snippet: ctx.trimmed.slice(0, 80),
          hint: 'Add descriptive `alt="..."` (or `alt=""` for decorative images).'
        })
      }
    }

    if (missingAria.length < 30) {
      const btnIdx = ctx.lineText.search(/<button\b/i)
      if (btnIdx !== -1) {
        const { tagText, endLine, endCol } = extractOpeningTag(ctx.lines, ctx.index, btnIdx)
        const hasLabel = /\b(?:aria-label|aria-labelledby|title)\s*=/.test(tagText)
        if (!hasLabel) {
          const afterInSameLine = ctx.lines[endLine]!.slice(endCol).trim()
          const nextNonEmpty =
            afterInSameLine ||
            ctx.lines
              .slice(endLine + 1, Math.min(ctx.lines.length, endLine + 3))
              .map((line) => line.trim())
              .find(Boolean) ||
            ''
          if (/^<svg\b/i.test(nextNonEmpty)) {
            missingAria.push({
              kind: 'missing_aria',
              severity: 'error',
              file: ctx.rel,
              line: lineNum,
              snippet: ctx.trimmed.slice(0, 80),
              hint: 'Add `aria-label` or `title` to icon-only `<button>`.'
            })
          }
        }
      }
    }

    if (missingAria.length < 30) {
      const divSpanIdx = ctx.lineText.search(/<(?:div|span)\b/i)
      if (divSpanIdx !== -1) {
        const { tagText } = extractOpeningTag(ctx.lines, ctx.index, divSpanIdx)
        if (CLICK_HANDLER_RE.test(tagText)) {
          const hasRole = /\brole\s*=/.test(tagText)
          const hasTabIndex = /\btabIndex\s*=|\btabindex\s*=/.test(tagText)
          if (!hasRole || !hasTabIndex) {
            missingAria.push({
              kind: 'clickable_non_interactive',
              severity: 'error',
              file: ctx.rel,
              line: lineNum,
              snippet: ctx.trimmed.slice(0, 80),
              hint: 'Use a native `<button>` or add `role="button"`, `tabIndex={0}`, and keyboard handler.'
            })
          }
        }
      }
    }

    if (missingAria.length < 30 && TW_OUTLINE_NONE_RE.test(ctx.lineText)) {
      const contextWindow = ctx.lines
        .slice(Math.max(0, ctx.index - 1), Math.min(ctx.lines.length, ctx.index + 2))
        .join(' ')
      if (!/\bfocus-visible:/.test(contextWindow)) {
        missingAria.push({
          kind: 'outline_none',
          severity: 'error',
          file: ctx.rel,
          line: lineNum,
          snippet: ctx.trimmed.slice(0, 80),
          hint: 'Pair `outline-none` with a visible `focus-visible:ring-*` or `focus-visible:outline-*` indicator.'
        })
      }
    }
  }

  if (missingAria.length < 30 && ctx.isStylesheet && CSS_OUTLINE_NONE_RE.test(ctx.lineText)) {
    const contextWindow = ctx.lines
      .slice(Math.max(0, ctx.index - 2), Math.min(ctx.lines.length, ctx.index + 3))
      .join(' ')
    if (!/focus-visible|box-shadow/i.test(contextWindow)) {
      missingAria.push({
        kind: 'outline_none',
        severity: 'error',
        file: ctx.rel,
        line: lineNum,
        snippet: ctx.trimmed.slice(0, 80),
        hint: 'Preserve keyboard focus visibility via `:focus-visible` when removing default `outline`.'
      })
    }
  }
}

export function scanLayoutAndCopyLine(ctx: LineScanContext, buckets: WorkspaceScanBuckets): void {
  const lineNum = ctx.index + 1
  if (buckets.layoutRisks.length < 30) {
    const twZ = TW_MAGIC_Z_RE.exec(ctx.lineText)
    const cssZ = CSS_MAGIC_Z_RE.exec(ctx.lineText)
    const zVal = twZ ? Number.parseInt(twZ[1]!, 10) : cssZ ? Number.parseInt(cssZ[1]!, 10) : null
    if (zVal !== null && ((twZ && zVal >= 100) || (cssZ && zVal >= 999))) {
      buckets.layoutRisks.push({
        kind: 'magic_z_index',
        severity: 'warning',
        file: ctx.rel,
        line: lineNum,
        snippet: `${twZ?.[0] ?? cssZ![0]} in ${ctx.trimmed.slice(0, 72)}`,
        hint: 'Replace magic z-index values with a documented layering token scale.'
      })
    }

    const twMicro = TW_MICRO_TEXT_RE.exec(ctx.lineText)
    const cssMicro = CSS_MICRO_TEXT_RE.exec(ctx.lineText)
    const pxVal = twMicro
      ? Number.parseFloat(twMicro[1]!)
      : cssMicro
        ? Number.parseFloat(cssMicro[1]!)
        : null
    if (pxVal !== null && pxVal > 0 && pxVal < 11) {
      buckets.layoutRisks.push({
        kind: 'micro_text',
        severity: 'warning',
        file: ctx.rel,
        line: lineNum,
        snippet: `${twMicro?.[0] ?? cssMicro![0]} in ${ctx.trimmed.slice(0, 72)}`,
        hint: 'Avoid illegible <11px micro-text; use at least 11-12px for captions/metadata.'
      })
    }
  }

  if (buckets.placeholderCopy.length < 20 && PLACEHOLDER_COPY_RE.test(ctx.lineText)) {
    buckets.placeholderCopy.push({
      kind: 'placeholder_copy',
      severity: 'warning',
      file: ctx.rel,
      line: lineNum,
      snippet: ctx.trimmed.slice(0, 80),
      hint: 'Replace placeholder/vague copy with plain, action-oriented UI microcopy.'
    })
  }
}
