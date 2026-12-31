import type { CommentThread } from '../comments/types'
import type { CritiqueState } from '../critique/types'
import { camelToKebab } from '../edit-mode/css-sanitize'
import type { ManualEditPatch, ManualEditStyleProp } from '../edit-mode/types'

export type DesignMemorySignalKind = 'studio-edit' | 'critique-note' | 'artifact-comment'
export type DesignMemoryTargetFile = 'DESIGN.md' | '.ceruden/rules.md'
export type DesignMemoryCategory =
  | 'spacing'
  | 'typography'
  | 'color'
  | 'radius'
  | 'accessibility'
  | 'copy'
  | 'layout'

export type DesignMemorySignal = {
  id: string
  kind: DesignMemorySignalKind
  category: DesignMemoryCategory
  selector?: string
  property?: string
  value?: string
  text: string
  createdAt: number
}

export const DESIGN_MEMORY_THEME_RULES: readonly {
  pattern: RegExp
  key: string
  category: DesignMemoryCategory
  title: string
  rule: string
}[] = [
  {
    pattern: /contrast|wcag|a11y|accessibility|focus ring|aria/i,
    key: 'theme:accessibility-contrast',
    category: 'accessibility',
    title: 'Enforce WCAG AA contrast & visible focus states',
    rule: 'Verify interactive controls and text meet WCAG 2.2 AA contrast (>= 4.5:1) with visible focus rings.'
  },
  {
    pattern: /token|semantic|hex|hardcoded color|palette/i,
    key: 'theme:semantic-tokens',
    category: 'color',
    title: 'Use semantic CSS tokens instead of raw colors',
    rule: 'Use semantic tokens (`var(--background)`, `var(--foreground)`, `var(--border)`, `var(--accent)`) instead of raw hex values.'
  },
  {
    pattern: /spacing|padding|margin|rhythm|cramped|breathing room|gap/i,
    key: 'theme:spacing-rhythm',
    category: 'spacing',
    title: 'Keep consistent spacing rhythm',
    rule: 'Maintain a consistent 4px/8px spacing scale across cards, drawers, and interactive controls.'
  },
  {
    pattern: /copy|concise|wording|label|headline|microcopy|jargon/i,
    key: 'theme:concise-copy',
    category: 'copy',
    title: 'Prefer concise, action-first microcopy',
    rule: 'Keep UI labels, empty states, and button copy direct, scannable, and free of filler.'
  },
  {
    pattern: /radius|pill|corner|rounded/i,
    key: 'theme:radius-consistency',
    category: 'radius',
    title: 'Standardize surface corner radii',
    rule: 'Apply consistent border-radius tokens across nested surfaces, inputs, and primary buttons.'
  }
]

export function matchDesignMemoryTheme(text: string) {
  return DESIGN_MEMORY_THEME_RULES.find((entry) => entry.pattern.test(text)) ?? null
}

function classifyStyleProp(prop: ManualEditStyleProp): DesignMemoryCategory {
  if (prop.startsWith('padding') || prop.startsWith('margin') || prop === 'gap') {
    return 'spacing'
  }
  if (
    prop.startsWith('font') ||
    prop === 'lineHeight' ||
    prop === 'letterSpacing' ||
    prop === 'textAlign'
  ) {
    return 'typography'
  }
  if (prop === 'borderRadius') {
    return 'radius'
  }
  if (prop === 'color' || prop === 'backgroundColor' || prop === 'borderColor') {
    return 'color'
  }
  return 'layout'
}

export function extractSignalsFromStudioEdits(
  patches: readonly ManualEditPatch[]
): DesignMemorySignal[] {
  const signals: DesignMemorySignal[] = []
  for (const patch of patches) {
    if (patch.kind !== 'set-style') {
      continue
    }
    for (const [prop, rawVal] of Object.entries(patch.styles)) {
      const value = typeof rawVal === 'string' ? rawVal.trim() : ''
      if (!value) {
        continue
      }
      const styleProp = prop as ManualEditStyleProp
      signals.push({
        id: `sig-edit-${patch.id}-${prop}`,
        kind: 'studio-edit',
        category: classifyStyleProp(styleProp),
        selector: patch.selector,
        property: prop,
        value,
        text: `${patch.label || patch.selector}: ${camelToKebab(styleProp)}: ${value}`,
        createdAt: patch.createdAt
      })
    }
  }
  return signals
}

export function extractSignalsFromCritiqueState(
  state: CritiqueState,
  now = Date.now()
): DesignMemorySignal[] {
  if (state.phase === 'idle') {
    return []
  }
  const signals: DesignMemorySignal[] = []
  for (const round of state.rounds) {
    for (const [role, view] of Object.entries(round.panelists)) {
      if (!view) {
        continue
      }
      for (let i = 0; i < view.mustFixes.length; i += 1) {
        const text = view.mustFixes[i].trim()
        if (!text) {
          continue
        }
        const theme = matchDesignMemoryTheme(text)
        signals.push({
          id: `sig-crit-${round.n}-${role}-${i}`,
          kind: 'critique-note',
          category:
            theme?.category ??
            (role === 'a11y' ? 'accessibility' : role === 'copy' ? 'copy' : 'layout'),
          text,
          createdAt: now
        })
      }
    }
  }
  return signals
}

export function extractSignalsFromCommentThreads(
  threads: readonly CommentThread[]
): DesignMemorySignal[] {
  const signals: DesignMemorySignal[] = []
  for (const thread of threads) {
    const body = thread.body.trim()
    if (!body) {
      continue
    }
    const theme = matchDesignMemoryTheme(body)
    signals.push({
      id: `sig-comment-${thread.id}`,
      kind: 'artifact-comment',
      category: theme?.category ?? 'layout',
      selector: thread.anchor.selector,
      text: body,
      createdAt: thread.updatedAt || thread.createdAt
    })
  }
  return signals
}
