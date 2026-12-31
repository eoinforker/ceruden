// @vitest-environment happy-dom
import { createElement } from 'react'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  buildSubagentTree,
  CerudenAdvisorNoteCard,
  CerudenAgentHubDrawer,
  CerudenCodemodAcceptCard,
  CerudenPlanVerifyBar,
  CerudenTtsrBadge,
  computePlanProgressPct,
  formatCompactTokens,
  summarizeSubagents,
  type CerudenSubagentNode
} from './index'

afterEach(() => {
  cleanup()
})

const SAMPLE_AGENTS: CerudenSubagentNode[] = [
  {
    id: 'root-omp',
    role: 'Architect',
    model: 'claude-opus-4',
    runtime: 'omp',
    worktreeBranch: 'feat/hud',
    status: 'running',
    inputTokens: 14_500,
    outputTokens: 3_200,
    transcriptPreview: 'Inspecting component hierarchy…'
  },
  {
    id: 'child-grok',
    parentId: 'root-omp',
    role: 'Test Writer',
    model: 'grok-3',
    runtime: 'grok',
    worktreeBranch: 'feat/hud-tests',
    status: 'failed',
    inputTokens: 4_000,
    outputTokens: 800
  }
]

describe('ceruden-hud pure helpers', () => {
  it('builds depth-ordered subagent trees and guards against cycles', () => {
    const rows = buildSubagentTree(SAMPLE_AGENTS)
    expect(rows.map((r) => [r.node.id, r.depth, r.childCount])).toEqual([
      ['root-omp', 0, 1],
      ['child-grok', 1, 0]
    ])
    const cycleRows = buildSubagentTree([
      { id: 'a', parentId: 'b', role: 'A', model: 'm', runtime: 'claude', status: 'running' },
      { id: 'b', parentId: 'a', role: 'B', model: 'm', runtime: 'antigravity', status: 'running' }
    ])
    expect(cycleRows).toHaveLength(2)
  })

  it('summarizes tokens and computes plan verification progress', () => {
    expect(summarizeSubagents(SAMPLE_AGENTS)).toEqual({
      total: 2,
      active: 1,
      totalInputTokens: 18_500,
      totalOutputTokens: 4_000
    })
    expect(formatCompactTokens(1_500)).toBe('1.5k')
    expect(formatCompactTokens(2_000_000)).toBe('2M')
    expect(
      computePlanProgressPct([
        { id: 'plan', label: 'Plan', status: 'completed' },
        { id: 'edit', label: 'Edit', status: 'active' },
        { id: 'verify', label: 'Visual Check', status: 'pending' },
        { id: 'done', label: 'Done', status: 'pending' }
      ])
    ).toBe(38)
  })
})

describe('ceruden-hud components', () => {
  it('toggles Agent Hub via Alt+A and fires Steer, Revive, and Kill actions', () => {
    const onSteer = vi.fn()
    const onRevive = vi.fn()
    const onKill = vi.fn()
    render(
      createElement(CerudenAgentHubDrawer, {
        agents: SAMPLE_AGENTS,
        onSteer,
        onRevive,
        onKill
      })
    )
    expect(screen.queryByText('Architect')).toBeNull()
    fireEvent.keyDown(window, { key: 'a', altKey: true })
    expect(screen.getByText('Architect')).toBeTruthy()
    expect(screen.getByText('Test Writer')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: /Steer/i }))
    const input = screen.getByPlaceholderText(/Send course correction/i)
    fireEvent.change(input, { target: { value: 'Prioritize accessibility' } })
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(onSteer).toHaveBeenCalledWith('root-omp', 'Prioritize accessibility')

    fireEvent.click(screen.getByRole('button', { name: /Revive/i }))
    expect(onRevive).toHaveBeenCalledWith('child-grok')

    fireEvent.click(screen.getByRole('button', { name: /Kill/i }))
    expect(onKill).toHaveBeenCalledWith('root-omp')
  })

  it('renders Advisor note severities and codemod Accept/Reject actions', () => {
    const onAcceptNote = vi.fn()
    const onDismissNote = vi.fn()
    render(
      createElement(CerudenAdvisorNoteCard, {
        note: {
          id: 'adv-1',
          severity: 'blocker',
          advisorModel: 'gemini-2.5-pro',
          message: 'Avoid storing plaintext token in localStorage.',
          filePath: 'src/auth.ts',
          line: 42
        },
        onAccept: onAcceptNote,
        onDismiss: onDismissNote
      })
    )
    expect(screen.getByText('Blocker')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /Accept/i }))
    expect(onAcceptNote).toHaveBeenCalledWith('adv-1')

    const onAcceptMod = vi.fn()
    const onRejectMod = vi.fn()
    render(
      createElement(CerudenCodemodAcceptCard, {
        codemod: {
          id: 'mod-1',
          summary: 'Migrate Button variants',
          totalReplacements: 3,
          files: [
            {
              filePath: 'src/ui/Bar.tsx',
              replacements: 3,
              beforeSnippet: '<Button kind="primary" />',
              afterSnippet: '<Button variant="default" />'
            }
          ]
        },
        onAccept: onAcceptMod,
        onReject: onRejectMod
      })
    )
    expect(screen.getByText('3 replacements')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /Reject/i }))
    expect(onRejectMod).toHaveBeenCalledWith('mod-1')
  })

  it('opens TTSR popover and triggers PlanVerifyBar step and symbol jump handlers', () => {
    const onToggleRule = vi.fn()
    render(
      createElement(CerudenTtsrBadge, {
        rules: [
          { id: 'r1', name: 'No raw hex', pattern: '#[0-9a-f]{6}', enabled: true, triggerCount: 2 }
        ],
        corrections: [
          {
            id: 'c1',
            ruleId: 'r1',
            ruleName: 'No raw hex',
            summary: 'Switched to var(--primary)',
            rewoundTokens: 36,
            at: Date.now()
          }
        ],
        onToggleRule
      })
    )
    fireEvent.click(screen.getByRole('button', { name: /Inspect Time-Traveling Stream Rules/i }))
    expect(screen.getByText('Switched to var(--primary)')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /^On$/i }))
    expect(onToggleRule).toHaveBeenCalledWith('r1', false)

    const onSelectStep = vi.fn()
    const onJumpToSymbol = vi.fn()
    render(
      createElement(CerudenPlanVerifyBar, {
        symbolChips: [
          { id: 's1', symbol: 'ArtifactPreview', filePath: 'src/ArtifactPreview.tsx', line: 84 }
        ],
        onSelectStep,
        onJumpToSymbol
      })
    )
    fireEvent.click(screen.getByRole('button', { name: /Visual Check/i }))
    expect(onSelectStep).toHaveBeenCalledWith(expect.objectContaining({ id: 'verify' }))
    fireEvent.click(screen.getByRole('button', { name: /ArtifactPreview/i }))
    expect(onJumpToSymbol).toHaveBeenCalledWith(
      expect.objectContaining({ symbol: 'ArtifactPreview' })
    )
  })
})
