import { test } from '../desktop/electron-fixtures/ceruden-app'
import { expect } from '@playwright/test'
import {
  configureGoldenStubAgent,
  getGoldenStubAgentLaunchEnv,
  launchGoldenStubAgentFromNewTab
} from './golden-stub-agent'
import {
  ensureTerminalVisible,
  waitForActiveWorktree,
  waitForSessionReady
} from '../desktop/renderer-probes/store'
import { focusActiveTerminalInput } from '../terminal/input/terminal'
import { getTerminalContent } from '../terminal/layout/terminal-pane-identity'

test.use({ launchEnv: getGoldenStubAgentLaunchEnv() })

test('launches an agent TUI with a live multiline composer', async ({ cerudenPage }) => {
  await waitForSessionReady(cerudenPage)
  await waitForActiveWorktree(cerudenPage)
  await ensureTerminalVisible(cerudenPage)
  await configureGoldenStubAgent(cerudenPage)
  await launchGoldenStubAgentFromNewTab(cerudenPage)

  const activeTab = cerudenPage.locator('[data-testid="sortable-tab"][data-active="true"]')
  await expect(activeTab).toHaveAttribute('data-tab-title', /Codex|Golden Stub Agent/i)

  await focusActiveTerminalInput(cerudenPage)
  await cerudenPage.keyboard.type('hello from e2e')
  await cerudenPage.keyboard.press('Shift+Enter')
  await cerudenPage.keyboard.type('second line')

  await expect
    .poll(() => getTerminalContent(cerudenPage), { timeout: 10_000 })
    .toContain('> hello from e2e\r\n  second line')
  expect(await getTerminalContent(cerudenPage)).not.toContain('GOLDEN_STUB_AGENT_SUBMITTED')
})
