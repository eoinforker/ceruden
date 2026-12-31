import type { TerminalTab } from '../../shared/workspace-layout/terminal-tab-types'

export const makeTerminalTab = (overrides: Partial<TerminalTab> = {}): TerminalTab => ({
  id: 'tab1',
  ptyId: 'pty1',
  worktreeId: 'repo1::/worktree',
  title: 'Terminal',
  customTitle: null,
  color: null,
  sortOrder: 0,
  createdAt: 1,
  ...overrides
})

export const TEST_LEAF_1 = '11111111-1111-4111-8111-111111111111'
export const TEST_LEAF_2 = '22222222-2222-4222-8222-222222222222'
export const TEST_LEAF_LIVE = '33333333-3333-4333-8333-333333333333'
