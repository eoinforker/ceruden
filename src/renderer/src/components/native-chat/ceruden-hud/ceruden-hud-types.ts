// Clean-room MIT types and pure helpers for Ceruden's visual multi-agent HUD.

export type CerudenSubagentRuntime = 'omp' | 'antigravity' | 'claude' | 'grok' | 'codex' | 'gemini'

export type CerudenSubagentStatus =
  | 'queued'
  | 'running'
  | 'waiting'
  | 'completed'
  | 'failed'
  | 'killed'

export type CerudenSubagentNode = {
  readonly id: string
  readonly parentId?: string | null
  readonly role: string
  readonly model: string
  readonly runtime: CerudenSubagentRuntime
  readonly worktreeBranch?: string
  readonly status: CerudenSubagentStatus
  readonly inputTokens?: number
  readonly outputTokens?: number
  readonly transcriptPreview?: string
  readonly updatedAt?: number
}

export type CerudenSubagentTreeRow = {
  readonly node: CerudenSubagentNode
  readonly depth: number
  readonly childCount: number
}

export type CerudenAdvisorSeverity = 'aside' | 'concern' | 'blocker'

export type CerudenAdvisorNoteStatus = 'pending' | 'accepted' | 'dismissed'

export type CerudenAdvisorNote = {
  readonly id: string
  readonly severity: CerudenAdvisorSeverity
  readonly advisorModel: string
  readonly title?: string
  readonly message: string
  readonly filePath?: string
  readonly line?: number
  readonly status?: CerudenAdvisorNoteStatus
}

export type CerudenCodemodFilePreview = {
  readonly filePath: string
  readonly replacements: number
  readonly beforeSnippet: string
  readonly afterSnippet: string
}

export type CerudenCodemodStatus = 'pending' | 'accepted' | 'rejected'

export type CerudenStagedCodemod = {
  readonly id: string
  readonly summary: string
  readonly rulePattern?: string
  readonly totalReplacements: number
  readonly files: readonly CerudenCodemodFilePreview[]
  readonly status?: CerudenCodemodStatus
}

export type CerudenTtsrRule = {
  readonly id: string
  readonly name: string
  readonly pattern: string
  readonly enabled: boolean
  readonly triggerCount: number
  readonly lastCorrection?: string
  readonly lastTriggeredAt?: number
}

export type CerudenTtsrCorrection = {
  readonly id: string
  readonly ruleId: string
  readonly ruleName: string
  readonly summary: string
  readonly rewoundTokens?: number
  readonly at: number
}

export type CerudenPlanStepId = 'plan' | 'edit' | 'verify' | 'done'

export type CerudenPlanStepStatus = 'pending' | 'active' | 'completed' | 'failed'

export type CerudenPlanStep = {
  readonly id: CerudenPlanStepId
  readonly label: string
  readonly status: CerudenPlanStepStatus
  readonly detail?: string
}

export type CerudenSymbolChip = {
  readonly id: string
  readonly symbol: string
  readonly filePath: string
  readonly line?: number
  readonly kind?: 'function' | 'component' | 'type' | 'file'
}

export type CerudenSubagentSummary = {
  readonly total: number
  readonly active: number
  readonly totalInputTokens: number
  readonly totalOutputTokens: number
}

export function formatCompactTokens(count: number): string {
  if (!Number.isFinite(count) || count <= 0) {
    return '0'
  }
  if (count >= 1_000_000) {
    return `${(count / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`
  }
  if (count >= 1_000) {
    return `${(count / 1_000).toFixed(1).replace(/\.0$/, '')}k`
  }
  return String(Math.round(count))
}

export function isSubagentActiveStatus(status: CerudenSubagentStatus): boolean {
  return status === 'running' || status === 'queued' || status === 'waiting'
}

export function summarizeSubagents(nodes: readonly CerudenSubagentNode[]): CerudenSubagentSummary {
  let active = 0
  let totalInputTokens = 0
  let totalOutputTokens = 0
  for (const node of nodes) {
    if (isSubagentActiveStatus(node.status)) {
      active += 1
    }
    totalInputTokens += Math.max(0, node.inputTokens ?? 0)
    totalOutputTokens += Math.max(0, node.outputTokens ?? 0)
  }
  return { total: nodes.length, active, totalInputTokens, totalOutputTokens }
}

export function buildSubagentTree(nodes: readonly CerudenSubagentNode[]): CerudenSubagentTreeRow[] {
  const byId = new Map<string, CerudenSubagentNode>()
  const childrenByParent = new Map<string, CerudenSubagentNode[]>()
  for (const node of nodes) {
    byId.set(node.id, node)
  }
  const roots: CerudenSubagentNode[] = []
  for (const node of nodes) {
    const parentId = node.parentId ?? null
    if (parentId && parentId !== node.id && byId.has(parentId)) {
      const siblings = childrenByParent.get(parentId)
      if (siblings) {
        siblings.push(node)
      } else {
        childrenByParent.set(parentId, [node])
      }
    } else {
      roots.push(node)
    }
  }

  const visited = new Set<string>()
  const rows: CerudenSubagentTreeRow[] = []

  const visit = (node: CerudenSubagentNode, depth: number): void => {
    if (visited.has(node.id)) {
      return
    }
    visited.add(node.id)
    const kids = childrenByParent.get(node.id) ?? []
    rows.push({ node, depth: Math.min(depth, 4), childCount: kids.length })
    for (const child of kids) {
      visit(child, depth + 1)
    }
  }

  for (const root of roots) {
    visit(root, 0)
  }
  // Visit any nodes stranded in a cycle.
  for (const node of nodes) {
    if (!visited.has(node.id)) {
      visit(node, 0)
    }
  }
  return rows
}

export function countActiveTtsrRules(rules: readonly CerudenTtsrRule[]): number {
  return rules.filter((rule) => rule.enabled).length
}

export function countTotalTtsrTriggers(
  rules: readonly CerudenTtsrRule[],
  corrections: readonly CerudenTtsrCorrection[]
): number {
  const fromRules = rules.reduce((sum, rule) => sum + Math.max(0, rule.triggerCount), 0)
  return Math.max(fromRules, corrections.length)
}

export function computePlanProgressPct(steps: readonly CerudenPlanStep[]): number {
  if (steps.length === 0) {
    return 0
  }
  let score = 0
  for (const step of steps) {
    if (step.status === 'completed') {
      score += 1
    } else if (step.status === 'active') {
      score += 0.5
    }
  }
  return Math.round((score / steps.length) * 100)
}
