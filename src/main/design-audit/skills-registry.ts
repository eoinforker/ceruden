// Adapted from can1357/oh-my-pi (MIT, see resources/licenses/oh-my-pi/LICENSE)
// and Ceruden design, hygiene, and open-weight runner modules.

export type DesignSkillStage = 'discover' | 'define' | 'design' | 'verify' | 'handoff'

export type DesignSkill = {
  readonly id: string
  readonly title: string
  readonly stage: DesignSkillStage
  readonly summary: string
  readonly promptTemplate: string
}

export const DESIGN_SKILLS: readonly DesignSkill[] = [
  {
    id: 'design-brief',
    title: 'Design Brief',
    stage: 'discover',
    summary: 'Distill audience, constraints, success criteria, and non-goals into a concise brief.',
    promptTemplate:
      'Write a sharp, actionable design brief for {{target}}. Include user goal, key states (empty, loading, error, ideal), visual constraints, and concrete acceptance criteria.'
  },
  {
    id: 'ascii-wireframes',
    title: 'ASCII Wireframes',
    stage: 'define',
    summary: 'Draft fast low-fidelity spatial wireframes directly in the terminal before coding.',
    promptTemplate:
      'Produce clean ASCII layout wireframes for {{target}} at desktop (1440px) and mobile (390px), showing hierarchy, primary CTA placement, and spacing rhythm.'
  },
  {
    id: 'extract-design-tokens',
    title: 'Extract Design Tokens',
    stage: 'define',
    summary: 'Extract colors, typography, radii, and spacing into a W3C DTCG JSON token set.',
    promptTemplate:
      'Scan {{target}} and extract semantic color, spacing, radius, and typography variables into valid W3C DTCG JSON ($value/$type), eliminating raw hardcoded hex colors.'
  },
  {
    id: 'html-mockup',
    title: 'HTML Mockup',
    stage: 'design',
    summary: 'Build a self-contained visual prototype to validate layout and typography rapidly.',
    promptTemplate:
      'Create a crisp, semantic interactive HTML/CSS prototype for {{target}} using the active design tokens and verify both 1440px and 390px viewports.'
  },
  {
    id: 'design-review',
    title: 'Design Review',
    stage: 'verify',
    summary: 'Run a structured visual hierarchy, alignment, density, and craft critique.',
    promptTemplate:
      'Run a ruthless design review on {{target}}. Capture desktop (1440x900) and mobile (390x844) views, inspect spacing, hierarchy, clipping, and chrome restraint, and fix every blocker.'
  },
  {
    id: 'accessibility-audit',
    title: 'Accessibility Audit',
    stage: 'verify',
    summary:
      'Verify WCAG 2.2 AA contrast (>= 4.5:1), focus rings, keyboard flows, and ARIA labels.',
    promptTemplate:
      'Audit {{target}} against WCAG 2.2 AA: contrast ratios across all themes, keyboard navigation, focus-visible indicators, ARIA roles, and semantic landmarks. Patch any failures.'
  },
  {
    id: 'audit-design-tokens',
    title: 'Audit Design Tokens',
    stage: 'verify',
    summary:
      'Detect raw hex drift, broken DTCG aliases, duplicate tokens, and contrast regressions.',
    promptTemplate:
      'Audit {{target}} for W3C DTCG token compliance: flag hardcoded hex colors, circular aliases, duplicate primitives, and failing contrast pairs, then align with the semantic token sheet.'
  },
  {
    id: 'ux-writing',
    title: 'UX Writing',
    stage: 'design',
    summary: 'Tighten labels, empty states, error messages, and button verbs into plain language.',
    promptTemplate:
      'Audit and refine all UI microcopy in {{target}}: remove jargon, clarify empty/error states, keep button labels action-oriented, and ensure zero truncation at narrow widths.'
  },
  {
    id: 'design-handoff',
    title: 'Design Handoff',
    stage: 'handoff',
    summary:
      'Produce a developer-ready spec mapping components, states, tokens, and responsive rules.',
    promptTemplate:
      'Generate a concise design handoff specification for {{target}} listing component props, token bindings, responsive breakpoints, motion timings, and edge states.'
  },
  {
    id: 'design-qa',
    title: 'Design QA',
    stage: 'handoff',
    summary: 'Run final pre-ship visual QA across desktop, mobile, and light/dark themes.',
    promptTemplate:
      'Execute final pre-ship Design QA on {{target}}: verify zero console errors, zero horizontal overflow, crisp typography, aligned tabular numbers, and theme parity.'
  }
]

export function findDesignSkill(id: string): DesignSkill | undefined {
  const normalized = id.trim().toLowerCase().replace(/^\/+/, '')
  return DESIGN_SKILLS.find((skill) => skill.id === normalized)
}

export function renderDesignSkillPrompt(skill: DesignSkill, target: string): string {
  const label = target.trim() || 'the current workspace UI'
  return skill.promptTemplate.replaceAll('{{target}}', label)
}
