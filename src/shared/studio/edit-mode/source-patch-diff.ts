import { camelToKebab } from './css-sanitize'
import type { CollapsedTargetEdits } from './source-patches'
import type { ManualEditStyleProp, ManualEditStyles } from './types'

export type SourcePatchTargetDiff = {
  targetId: string
  selector: string
  label: string
  cssBefore: string[]
  cssAfter: string[]
  tailwindClasses: string[]
  unifiedDiff: string
  textChange?: { previous: string; value: string }
}

export type SourcePatchDiffBundle = {
  pageUrl: string
  targets: SourcePatchTargetDiff[]
  combinedCss: string
  combinedUnifiedDiff: string
  suggestedTailwindClasses: string[]
  patchCount: number
}

const SPACING_PX_TO_TW: Record<string, string> = {
  '0px': '0',
  '2px': '0.5',
  '4px': '1',
  '6px': '1.5',
  '8px': '2',
  '10px': '2.5',
  '12px': '3',
  '16px': '4',
  '20px': '5',
  '24px': '6',
  '32px': '8',
  '40px': '10',
  '48px': '12',
  '64px': '16'
}

const RADIUS_PX_TO_TW: Record<string, string> = {
  '0px': 'rounded-none',
  '2px': 'rounded-xs',
  '4px': 'rounded-sm',
  '6px': 'rounded-md',
  '8px': 'rounded-lg',
  '12px': 'rounded-xl',
  '16px': 'rounded-2xl',
  '24px': 'rounded-3xl',
  '999px': 'rounded-full',
  '9999px': 'rounded-full'
}

const WEIGHT_TO_TW: Record<string, string> = {
  '300': 'font-light',
  '400': 'font-normal',
  '500': 'font-medium',
  '600': 'font-semibold',
  '700': 'font-bold',
  '800': 'font-extrabold'
}

const KEYWORD_MAPS: Partial<Record<ManualEditStyleProp, Record<string, string>>> = {
  display: {
    block: 'block',
    flex: 'flex',
    'inline-flex': 'inline-flex',
    grid: 'grid',
    'inline-block': 'inline-block',
    inline: 'inline',
    none: 'hidden'
  },
  flexDirection: {
    row: 'flex-row',
    column: 'flex-col',
    'row-reverse': 'flex-row-reverse',
    'column-reverse': 'flex-col-reverse'
  },
  justifyContent: {
    'flex-start': 'justify-start',
    center: 'justify-center',
    'flex-end': 'justify-end',
    'space-between': 'justify-between',
    'space-around': 'justify-around'
  },
  alignItems: {
    stretch: 'items-stretch',
    'flex-start': 'items-start',
    center: 'items-center',
    'flex-end': 'items-end',
    baseline: 'items-baseline'
  },
  textAlign: {
    left: 'text-left',
    center: 'text-center',
    right: 'text-right',
    justify: 'text-justify'
  }
}

const SPACING_PREFIX: Partial<Record<ManualEditStyleProp, string>> = {
  padding: 'p',
  paddingTop: 'pt',
  paddingRight: 'pr',
  paddingBottom: 'pb',
  paddingLeft: 'pl',
  margin: 'm',
  marginTop: 'mt',
  marginRight: 'mr',
  marginBottom: 'mb',
  marginLeft: 'ml',
  gap: 'gap'
}

const ARBITRARY_PREFIX: Partial<Record<ManualEditStyleProp, string>> = {
  width: 'w',
  height: 'h',
  minHeight: 'min-h',
  fontSize: 'text',
  lineHeight: 'leading',
  letterSpacing: 'tracking',
  color: 'text',
  backgroundColor: 'bg',
  borderColor: 'border'
}

function sanitizeTwArbitrary(raw: string): string {
  return raw.trim().replace(/\s+/g, '_')
}

/** Deterministically map a curated Studio CSS declaration to a Tailwind v4 utility class. */
export function mapCssPropToTailwind(prop: ManualEditStyleProp, rawValue: string): string | null {
  const value = rawValue.trim()
  if (!value) {
    return null
  }
  const keywordMap = KEYWORD_MAPS[prop]
  if (keywordMap) {
    return keywordMap[value] ?? null
  }
  if (prop === 'borderRadius') {
    return RADIUS_PX_TO_TW[value] ?? `rounded-[${sanitizeTwArbitrary(value)}]`
  }
  if (prop === 'fontWeight') {
    return WEIGHT_TO_TW[value] ?? `font-[${sanitizeTwArbitrary(value)}]`
  }
  if (prop === 'opacity') {
    const num = Number(value)
    return Number.isFinite(num) && num >= 0 && num <= 1 ? `opacity-${Math.round(num * 100)}` : null
  }
  const spacingPrefix = SPACING_PREFIX[prop]
  if (spacingPrefix) {
    const token = SPACING_PX_TO_TW[value]
    return token ? `${spacingPrefix}-${token}` : `${spacingPrefix}-[${sanitizeTwArbitrary(value)}]`
  }
  const arbPrefix = ARBITRARY_PREFIX[prop]
  return arbPrefix ? `${arbPrefix}-[${sanitizeTwArbitrary(value)}]` : null
}

/** Build deterministic CSS + Tailwind unified diff bundles from collapsed Studio edits. */
export function buildSourcePatchDiffFromCollapsed(
  collapsed: readonly CollapsedTargetEdits[],
  combinedCss: string,
  options: {
    pageUrl?: string
    baselineStylesByTarget?: Readonly<Record<string, Partial<ManualEditStyles>>>
  } = {}
): SourcePatchDiffBundle {
  const targets: SourcePatchTargetDiff[] = []
  const allTailwind = new Set<string>()
  let patchCount = 0

  for (const entry of collapsed) {
    const baseline = options.baselineStylesByTarget?.[entry.targetId] ?? {}
    const props = (Object.entries(entry.styles) as [ManualEditStyleProp, string][]).sort(
      ([a], [b]) => a.localeCompare(b)
    )
    const cssBefore: string[] = []
    const cssAfter: string[] = []
    const tailwindClasses: string[] = []
    const diffLines: string[] = [`--- a/${entry.selector}`, `+++ b/${entry.selector}`]

    for (const [prop, value] of props) {
      patchCount += 1
      const kebab = camelToKebab(prop)
      const prev = baseline[prop]?.trim()
      if (prev) {
        cssBefore.push(`${kebab}: ${prev};`)
        diffLines.push(`- ${kebab}: ${prev};`)
      }
      cssAfter.push(`${kebab}: ${value};`)
      diffLines.push(`+ ${kebab}: ${value};`)
      const tw = mapCssPropToTailwind(prop, value)
      if (tw) {
        tailwindClasses.push(tw)
        allTailwind.add(tw)
      }
    }
    if (entry.text) {
      patchCount += 1
      diffLines.push(`- text: ${JSON.stringify(entry.text.previous)}`)
      diffLines.push(`+ text: ${JSON.stringify(entry.text.value)}`)
    }
    targets.push({
      targetId: entry.targetId,
      selector: entry.selector,
      label: entry.label,
      cssBefore,
      cssAfter,
      tailwindClasses,
      unifiedDiff: diffLines.join('\n'),
      ...(entry.text ? { textChange: entry.text } : {})
    })
  }

  return {
    pageUrl: options.pageUrl?.trim() ?? '',
    targets,
    combinedCss,
    combinedUnifiedDiff: targets.map((t) => t.unifiedDiff).join('\n\n'),
    suggestedTailwindClasses: Array.from(allTailwind),
    patchCount
  }
}
