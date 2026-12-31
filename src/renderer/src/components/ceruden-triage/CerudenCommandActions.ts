// Clean-room MIT Cmd+K command action registry for Ceruden desktop workflows.

export type CerudenCommandId =
  | 'ceruden.atmosphere.switch'
  | 'ceruden.studio.toggle'
  | 'ceruden.canvas.open'
  | 'ceruden.agentHub.toggle'
  | 'ceruden.design.audit'
  | 'ceruden.hygiene.audit'
  | 'ceruden.runners.open'
  | 'ceruden.cloud.manage'
  | 'ceruden.chats.import'
  | 'ceruden.tailscale.serve'
  | 'ceruden.shoulder.share'

export type CerudenCommandCategory =
  | 'appearance'
  | 'studio'
  | 'agents'
  | 'security'
  | 'runtime'
  | 'sharing'

export type CerudenCommandAction = {
  readonly id: CerudenCommandId
  readonly title: string
  readonly titleKey: string
  readonly description: string
  readonly descriptionKey: string
  readonly category: CerudenCommandCategory
  readonly keywords: readonly string[]
  readonly shortcut?: string
}

export type CerudenBoundCommandAction = CerudenCommandAction & {
  readonly run: () => void | Promise<void>
}

export type CerudenCommandHandlers = Partial<Record<CerudenCommandId, () => void | Promise<void>>>

export const CERUDEN_COMMAND_ACTIONS: readonly CerudenCommandAction[] = [
  {
    id: 'ceruden.atmosphere.switch',
    title: 'Switch Atmosphere',
    titleKey: 'ceruden.cmd.switchAtmosphere.title',
    description: 'Cycle between Ceruden Daylight, Night, and Split Atelier surfaces.',
    descriptionKey: 'ceruden.cmd.switchAtmosphere.description',
    category: 'appearance',
    keywords: ['theme', 'daylight', 'night', 'hazel', 'palette', 'appearance', 'atmosphere']
  },
  {
    id: 'ceruden.studio.toggle',
    title: 'Toggle Ceruden Studio',
    titleKey: 'ceruden.cmd.toggleStudio.title',
    description: 'Open or close the live design critique and annotation drawer.',
    descriptionKey: 'ceruden.cmd.toggleStudio.description',
    category: 'studio',
    keywords: ['studio', 'design', 'drawer', 'annotate', 'ceru']
  },
  {
    id: 'ceruden.canvas.open',
    title: 'Open Design',
    titleKey: 'ceruden.cmd.openDesign.title',
    description: 'Shuffle layouts for your words, then export one or build it with an agent.',
    descriptionKey: 'ceruden.cmd.openDesign.description',
    category: 'studio',
    keywords: ['design', 'canvas', 'poster', 'layout', 'mockup']
  },
  {
    id: 'ceruden.agentHub.toggle',
    title: 'Toggle Agent Hub',
    titleKey: 'ceruden.cmd.toggleAgentHub.title',
    description: 'Inspect live subagent worktrees, tokens, and Steer/Revive/Kill controls.',
    descriptionKey: 'ceruden.cmd.toggleAgentHub.description',
    category: 'agents',
    keywords: ['subagents', 'omp', 'worktree', 'fanout', 'hub', 'workers'],
    shortcut: 'Alt+A'
  },
  {
    id: 'ceruden.design.audit',
    title: 'Run Design Audit',
    titleKey: 'ceruden.cmd.runDesignAudit.title',
    description: 'Audit workspace DTCG tokens and WCAG AA/AAA contrast pairs.',
    descriptionKey: 'ceruden.cmd.runDesignAudit.description',
    category: 'studio',
    keywords: ['wcag', 'contrast', 'tokens', 'dtcg', 'audit', 'design']
  },
  {
    id: 'ceruden.hygiene.audit',
    title: 'Run Security Hygiene',
    titleKey: 'ceruden.cmd.runSecurityHygiene.title',
    description: 'Scan workspace for secrets, AGPL/GPL licenses, brand drift, and export SARIF.',
    descriptionKey: 'ceruden.cmd.runSecurityHygiene.description',
    category: 'security',
    keywords: ['security', 'secrets', 'license', 'agpl', 'sarif', 'hygiene']
  },
  {
    id: 'ceruden.runners.open',
    title: 'Open open-weight runners',
    titleKey: 'ceruden.cmd.openRunners.title',
    description: 'Probe Ollama, LM Studio, vLLM, llama.cpp, copy models.yaml, or export Colab L4.',
    descriptionKey: 'ceruden.cmd.openRunners.description',
    category: 'runtime',
    keywords: ['ollama', 'lmstudio', 'vllm', 'llama.cpp', 'colab', 'local', 'open-weight']
  },
  {
    id: 'ceruden.cloud.manage',
    title: 'Manage Ceruden Cloud',
    titleKey: 'ceruden.cmd.manageCloud.title',
    description:
      'Start or stop laptop-closed E2EE cloud sandboxes on Cloudflare, Fly, SSH, or Tailscale.',
    descriptionKey: 'ceruden.cmd.manageCloud.description',
    category: 'runtime',
    keywords: ['cloud', 'sandbox', 'cloudflare', 'fly', 'ssh', 'e2ee', 'remote']
  },
  {
    id: 'ceruden.chats.import',
    title: 'Import Chats',
    titleKey: 'ceruden.cmd.importChats.title',
    description:
      'Import conversation history from ChatGPT, Claude, Gemini, Grok, Markdown, or JSONL.',
    descriptionKey: 'ceruden.cmd.importChats.description',
    category: 'agents',
    keywords: ['import', 'history', 'chatgpt', 'claude', 'gemini', 'grok', 'jsonl']
  },
  {
    id: 'ceruden.tailscale.serve',
    title: 'Tailscale Serve',
    titleKey: 'ceruden.cmd.tailscaleServe.title',
    description: 'Start or manage private Tailnet HTTPS access without a cloud relay.',
    descriptionKey: 'ceruden.cmd.tailscaleServe.description',
    category: 'sharing',
    keywords: ['tailscale', 'tailnet', 'https', 'phone', 'remote', 'serve']
  },
  {
    id: 'ceruden.shoulder.share',
    title: 'Over-the-shoulder share',
    titleKey: 'ceruden.cmd.shoulderShare.title',
    description: 'Create an ephemeral read-only or guided sharing link with audit log.',
    descriptionKey: 'ceruden.cmd.shoulderShare.description',
    category: 'sharing',
    keywords: ['share', 'shoulder', 'ephemeral', 'link', 'pair', 'review']
  }
]

export function filterCerudenCommands<T extends CerudenCommandAction>(
  query: string,
  actions: readonly T[] = CERUDEN_COMMAND_ACTIONS as readonly T[]
): T[] {
  const normalized = query.trim().toLowerCase()
  if (!normalized) {
    return [...actions]
  }
  const terms = normalized.split(/\s+/).filter(Boolean)
  return actions.filter((action) => {
    const haystack = [
      action.title,
      action.description,
      action.category,
      action.id,
      ...action.keywords
    ]
      .join(' ')
      .toLowerCase()
    return terms.every((term) => haystack.includes(term))
  })
}

export function createCerudenCommandRegistry(
  handlers: CerudenCommandHandlers,
  actions: readonly CerudenCommandAction[] = CERUDEN_COMMAND_ACTIONS
): CerudenBoundCommandAction[] {
  return actions.map((action) => ({
    ...action,
    run: () => handlers[action.id]?.()
  }))
}
