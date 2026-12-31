import { camelToKebab } from '../edit-mode/css-sanitize'
import {
  extractSignalsFromCommentThreads,
  extractSignalsFromCritiqueState,
  extractSignalsFromStudioEdits,
  matchDesignMemoryTheme,
  type DesignMemoryCategory,
  type DesignMemorySignal,
  type DesignMemorySignalKind,
  type DesignMemoryTargetFile
} from './design-memory-signals'

export {
  extractSignalsFromCommentThreads,
  extractSignalsFromCritiqueState,
  extractSignalsFromStudioEdits,
  type DesignMemoryCategory,
  type DesignMemorySignal,
  type DesignMemorySignalKind,
  type DesignMemoryTargetFile
}

export type DesignMemoryProposalStatus = 'pending' | 'approved' | 'dismissed'

export type DesignMemoryProposal = {
  id: string
  title: string
  ruleText: string
  category: DesignMemoryCategory
  targetFile: DesignMemoryTargetFile
  evidenceCount: number
  evidenceSummaries: string[]
  confidence: number
  status: DesignMemoryProposalStatus
  createdAt: number
}

function normalizeRuleKey(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

/**
 * Distill repeated Studio edits, Critique notes, and Artifact comments into proposed
 * `.ceruden/rules.md` / `DESIGN.md` rules. Proposals ALWAYS require explicit user approval.
 */
export function distillDesignMemoryProposals(
  signals: readonly DesignMemorySignal[],
  options: {
    minOccurrences?: number
    existingRuleTexts?: readonly string[]
    targetFile?: DesignMemoryTargetFile
    now?: number
  } = {}
): DesignMemoryProposal[] {
  const minOccurrences = Math.max(2, Math.round(options.minOccurrences ?? 2))
  const targetFile: DesignMemoryTargetFile = options.targetFile ?? 'DESIGN.md'
  const now = options.now ?? Date.now()
  const existingKeys = new Set((options.existingRuleTexts ?? []).map(normalizeRuleKey))
  const groups = new Map<
    string,
    { title: string; ruleText: string; category: DesignMemoryCategory; evidence: string[] }
  >()

  for (const sig of signals) {
    if (sig.kind === 'studio-edit' && sig.property && sig.value) {
      const kebab = camelToKebab(sig.property)
      const key = `style:${kebab}=${sig.value.toLowerCase()}`
      const cur = groups.get(key) ?? {
        title: `Standardize ${kebab} to ${sig.value}`,
        ruleText: `Prefer \`${kebab}: ${sig.value}\` for matching UI surfaces and controls.`,
        category: sig.category,
        evidence: []
      }
      cur.evidence.push(sig.text)
      groups.set(key, cur)
      continue
    }
    const theme = matchDesignMemoryTheme(sig.text)
    if (theme) {
      const cur = groups.get(theme.key) ?? {
        title: theme.title,
        ruleText: theme.rule,
        category: theme.category,
        evidence: []
      }
      cur.evidence.push(sig.text)
      groups.set(theme.key, cur)
    }
  }

  const proposals: DesignMemoryProposal[] = []
  for (const [key, group] of groups.entries()) {
    if (
      group.evidence.length < minOccurrences ||
      existingKeys.has(normalizeRuleKey(group.ruleText))
    ) {
      continue
    }
    proposals.push({
      id: `mem-${key.replace(/[^a-z0-9]+/gi, '-')}`,
      title: group.title,
      ruleText: group.ruleText,
      category: group.category,
      targetFile,
      evidenceCount: group.evidence.length,
      evidenceSummaries: group.evidence.slice(0, 4),
      confidence: Math.min(0.95, Number((0.55 + group.evidence.length * 0.12).toFixed(2))),
      status: 'pending',
      createdAt: now
    })
  }
  return proposals.sort((a, b) => b.evidenceCount - a.evidenceCount || a.id.localeCompare(b.id))
}

export function approveDesignMemoryProposal(
  proposals: readonly DesignMemoryProposal[],
  id: string
): DesignMemoryProposal[] {
  return proposals.map((item) => (item.id === id ? { ...item, status: 'approved' } : item))
}

export function dismissDesignMemoryProposal(
  proposals: readonly DesignMemoryProposal[],
  id: string
): DesignMemoryProposal[] {
  return proposals.map((item) => (item.id === id ? { ...item, status: 'dismissed' } : item))
}

/** Format ONLY explicitly approved proposals into a Markdown snippet for `DESIGN.md` / `.ceruden/rules.md`. */
export function formatApprovedRulesMarkdown(
  proposals: readonly DesignMemoryProposal[],
  targetFile: DesignMemoryTargetFile = 'DESIGN.md'
): string {
  const approved = proposals.filter((item) => item.status === 'approved')
  if (approved.length === 0) {
    return ''
  }
  return [
    `## Ceruden Design Memory (${targetFile})`,
    '',
    ...approved.map((item) => `- **${item.title}** (${item.category}): ${item.ruleText}`)
  ].join('\n')
}
