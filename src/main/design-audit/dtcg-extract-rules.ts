// Adapted from can1357/oh-my-pi (MIT, see resources/licenses/oh-my-pi/LICENSE)
// and Ceruden design, hygiene, and open-weight runner modules.

import { parseCssColorToRgb, rgbToHex } from './wcag-contrast'

export type ExtractedTokenGroup =
  | 'color'
  | 'spacing'
  | 'radius'
  | 'fontSize'
  | 'fontFamily'
  | 'shadow'

export const GROUP_DTCG_TYPE: Record<ExtractedTokenGroup, string> = {
  color: 'color',
  spacing: 'dimension',
  radius: 'dimension',
  fontSize: 'dimension',
  fontFamily: 'fontFamily',
  shadow: 'shadow'
}

export const CSS_CUSTOM_PROP_ANY_RE = /(--[a-zA-Z0-9_-]+)\s*:\s*([^;{}\n]+)/g
export const CSS_VAR_REF_RE = /^var\(\s*(--[a-zA-Z0-9_-]+)\s*(?:,\s*(.+))?\)$/i
const CSS_DIMENSION_RE = /^(?:0|-?\d+(?:\.\d+)?(?:px|rem|em|%|vw|vh|ch))$/i

const RADIUS_VAR_RE = /(?:^|[-_])(?:radius|radii|rounded|corner)(?:$|[-_])/i
const FONT_SIZE_VAR_RE =
  /(?:^|[-_])(?:font-size|fontsize|text-size|fs)(?:$|[-_])|(?:^|[-_])text-(?:2xs|xs|sm|base|md|lg|xl|2xl|3xl|4xl)(?:$|[-_])/i
const SPACING_VAR_RE =
  /(?:^|[-_])(?:space|spacing|gap|pad|padding|margin|gutter|size|inset|sp|step|unit|width|height)(?:$|[-_])/i
const FONT_FAMILY_VAR_RE = /(?:^|[-_])(?:font|family|sans|serif|mono|display)(?:$|[-_])/i
const FONT_FAMILY_EXCLUDE_RE =
  /(?:^|[-_])(?:size|weight|height|tracking|leading|style|variant)(?:$|[-_])/i
const SHADOW_VAR_RE = /(?:^|[-_])(?:shadow|elevation)(?:$|[-_])/i

export function humanizeTokenName(rawName: string, group: ExtractedTokenGroup): string {
  const base = rawName
    .replace(/^--+/, '')
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/_/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')

  const prefixByGroup: Record<ExtractedTokenGroup, RegExp> = {
    color: /^(?:color|clr|palette|c)-/,
    spacing: /^(?:spacing|space|sp)-/,
    radius: /^(?:border-radius|radius|radii|rounded)-/,
    fontSize: /^(?:font-size|fontsize|text-size|fs)-/,
    fontFamily: /^(?:font-family|fontfamily|font)-/,
    shadow: /^(?:box-shadow|shadow)-/
  }

  const stripped = base.replace(prefixByGroup[group], '').replace(/^-|-$/g, '')
  return stripped || base || 'token'
}

export function classifyCssVar(
  rawName: string,
  rawValue: string
): { group: ExtractedTokenGroup; value: string } | null {
  const value = rawValue.replace(/\s*!important\s*$/i, '').trim()
  if (!value) {
    return null
  }

  const rgb = parseCssColorToRgb(value, { requireOpaque: true })
  if (rgb) {
    return { group: 'color', value: rgbToHex(rgb) }
  }

  if (CSS_DIMENSION_RE.test(value)) {
    if (RADIUS_VAR_RE.test(rawName)) {
      return { group: 'radius', value }
    }
    if (FONT_SIZE_VAR_RE.test(rawName)) {
      return { group: 'fontSize', value }
    }
    if (SPACING_VAR_RE.test(rawName)) {
      return { group: 'spacing', value }
    }
    return null
  }

  if (SHADOW_VAR_RE.test(rawName) && /\d+px/.test(value)) {
    return { group: 'shadow', value }
  }

  if (
    FONT_FAMILY_VAR_RE.test(rawName) &&
    !FONT_FAMILY_EXCLUDE_RE.test(rawName) &&
    /[a-zA-Z]/.test(value) &&
    !/^(?:var\(|calc\(|rgb|hsl|#)/i.test(value)
  ) {
    return { group: 'fontFamily', value }
  }

  return null
}

export function stripCssComments(text: string): string {
  return text.replace(/\/\*[\s\S]*?\*\//g, '')
}

export function extractTailwindConfigTokens(
  content: string,
  relPath: string,
  addToken: (
    group: ExtractedTokenGroup,
    rawName: string,
    value: string,
    sourceLabel: string
  ) => void
): void {
  const blockPatterns: { key: string; group: ExtractedTokenGroup }[] = [
    { key: 'colors', group: 'color' },
    { key: 'spacing', group: 'spacing' },
    { key: 'borderRadius', group: 'radius' }
  ]

  for (const { key, group } of blockPatterns) {
    const blockRe = new RegExp(`\\b${key}\\s*:\\s*\\{([^{}]{1,4000})\\}`, 'g')
    for (const match of content.matchAll(blockRe)) {
      const body = match[1]!
      const pairRe = /["']?([a-zA-Z0-9_-]+)["']?\s*:\s*["']([^"']+)["']/g
      for (const pair of body.matchAll(pairRe)) {
        const tokenKey = pair[1]!
        const rawVal = pair[2]!.trim()
        if (group === 'color') {
          const rgb = parseCssColorToRgb(rawVal, { requireOpaque: true })
          if (rgb) {
            addToken('color', tokenKey, rgbToHex(rgb), `${key}.${tokenKey} (${relPath})`)
          }
        } else if (CSS_DIMENSION_RE.test(rawVal)) {
          addToken(group, tokenKey, rawVal, `${key}.${tokenKey} (${relPath})`)
        }
      }
    }
  }
}
