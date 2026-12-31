import type { Translate } from '@/i18n/use-translate'
import {
  CRITIQUE_PANELIST_ROLES,
  CRITIQUE_ROLE_WEIGHTS,
  STUDIO_VIEWPORT_PRESETS,
  type CritiquePanelistRole,
  type StudioViewportPreset
} from '../../../../shared/studio'

export const STUDIO_CRITIQUE_THRESHOLD = 8.5
export const STUDIO_CRITIQUE_SCALE = 10
export const STUDIO_CRITIQUE_MAX_ROUNDS = 1

function sanitizeInline(value: string): string {
  return value
    .replace(/[\r\n]+/g, ' ')
    .replace(/`/g, '\\`')
    .trim()
}

export function formatStudioInlineCode(value: string): string {
  const flat = value.replace(/[\r\n]+/g, ' ').trim()
  let maxRun = 0
  let current = 0
  for (let i = 0; i < flat.length; i += 1) {
    if (flat[i] === '`') {
      current += 1
      if (current > maxRun) {
        maxRun = current
      }
    } else {
      current = 0
    }
  }
  const ticks = '`'.repeat(maxRun + 1)
  const pad = maxRun > 0 && (flat.startsWith('`') || flat.endsWith('`')) ? ' ' : ''
  return `${ticks}${pad}${flat}${pad}${ticks}`
}

export function appendStudioScreenshotSection(
  prompt: string,
  screenshotPath: string | null
): string {
  const trimmed = prompt.trimEnd()
  const path = screenshotPath?.trim()
  if (!trimmed || !path) {
    return trimmed
  }
  return `${trimmed}\n\n**Screenshot (open this file):**\n- ${formatStudioInlineCode(path)}`
}

const LANE_FOCUS: Record<CritiquePanelistRole, { roleName: string; focus: string }> = {
  designer: {
    roleName: 'Designer',
    focus: 'visual hierarchy, spacing rhythm, layout balance, and craft'
  },
  critic: {
    roleName: 'Critic',
    focus: 'restraint, chrome density, user-flow friction, and focal clarity'
  },
  brand: {
    roleName: 'Brand',
    focus: 'palette cohesion, typography, surface hierarchy, and token alignment'
  },
  a11y: {
    roleName: 'Accessibility',
    focus: 'contrast, focus indicators, target sizes, and semantic structure'
  },
  copy: {
    roleName: 'Copy',
    focus: 'clarity, concision, honesty, and empty/error state wording'
  }
}

function formatViewportSummary(viewport: StudioViewportPreset): string {
  const dims = STUDIO_VIEWPORT_PRESETS[viewport]
  if (!dims) {
    return 'Fluid'
  }
  return `${viewport} (${dims.width}x${dims.height})`
}

export function buildStudioCritiquePrompt({
  pageUrl,
  viewport,
  pendingEditsMarkdown,
  openCommentsMarkdown,
  t
}: {
  pageUrl: string
  viewport: StudioViewportPreset
  pendingEditsMarkdown?: string
  openCommentsMarkdown?: string
  t: Translate
}): string {
  const targetUrl = sanitizeInline(pageUrl) || t('perient.studio.critique.currentPage', 'this page')
  const lanes = CRITIQUE_PANELIST_ROLES.map((role, index) => {
    const meta = LANE_FOCUS[role]
    const weightPct = Math.round((CRITIQUE_ROLE_WEIGHTS[role] ?? 0) * 100)
    const weightLabel =
      weightPct > 0 ? `${weightPct}% composite weight` : 'advisory lead, unweighted in composite'
    return `${index + 1}. **${meta.roleName}** (${weightLabel}) · ${meta.focus}.`
  })

  const sections = [
    [
      '## Ceruden Studio · 5-Lane Design Critique',
      `Page: ${targetUrl}`,
      `Viewport: ${formatViewportSummary(viewport)}`,
      '',
      `Review this page across all five lanes. Score each panelist from 0 to ${STUDIO_CRITIQUE_SCALE}, compute the weighted composite across the four scored judges (target ${STUDIO_CRITIQUE_THRESHOLD.toFixed(1)}/${STUDIO_CRITIQUE_SCALE}; Designer is advisory so the composite stays independent), and give a short verdict plus concrete must-fixes per lane:`,
      '',
      ...lanes
    ].join('\n'),
    pendingEditsMarkdown?.trim() ?? '',
    openCommentsMarkdown?.trim() ?? ''
  ].filter(Boolean)

  return sections.join('\n\n')
}
