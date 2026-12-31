import { test } from '../desktop/electron-fixtures/ceruden-app'
import { expect } from '@playwright/test'
import {
  configureGoldenStubAgent,
  getGoldenStubAgentLaunchEnv,
  GOLDEN_STUB_EXIT_MARKER,
  launchGoldenStubAgentFromNewTab
} from './golden-stub-agent'
import {
  ensureTerminalVisible,
  waitForActiveWorktree,
  waitForSessionReady
} from '../desktop/renderer-probes/store'
import { waitForRestoredTerminalInputReady } from '../terminal/readiness/restored-terminal-input-readiness'
import { waitForActivePanePtyId, waitForActiveTerminalKeyboard } from '../terminal/input/terminal'
import { waitForTerminalOutput } from '../terminal/layout/terminal-pane-operations'
import { createTerminalTabFromMenu } from '../terminal/layout/terminal-tab-menu'

test.use({ launchEnv: getGoldenStubAgentLaunchEnv() })

// Split the marker so terminal input echo cannot impersonate successful shell execution.
function buildSplitMarkerEcho(prefix: string, suffix: string): { command: string; marker: string } {
  const command =
    process.platform === 'win32'
      ? `Write-Output ('${prefix}' + '${suffix}')`
      : `echo "${prefix}""${suffix}"`
  return { command, marker: `${prefix}${suffix}` }
}

test('opens a clean live shell after an agent exits', async ({ cerudenPage }) => {
  await waitForSessionReady(cerudenPage)
  await waitForActiveWorktree(cerudenPage)
  await ensureTerminalVisible(cerudenPage)
  await configureGoldenStubAgent(cerudenPage)
  await launchGoldenStubAgentFromNewTab(cerudenPage)

  await cerudenPage.keyboard.type('exit')
  await cerudenPage.keyboard.press('Enter')
  await waitForTerminalOutput(cerudenPage, GOLDEN_STUB_EXIT_MARKER, 15_000)

  const tabsBeforeShell = await cerudenPage.locator('[data-testid="sortable-tab"]').count()
  await createTerminalTabFromMenu(cerudenPage)
  await expect(cerudenPage.locator('[data-testid="sortable-tab"]')).toHaveCount(tabsBeforeShell + 1)
  const shellPtyId = await waitForActivePanePtyId(cerudenPage)
  // A bound pane can precede transport readiness; wait or marker keystrokes may be dropped.
  expect(await waitForRestoredTerminalInputReady(cerudenPage, shellPtyId)).toBe(true)

  const afterAgent = buildSplitMarkerEcho('after-', 'agent')
  await waitForActiveTerminalKeyboard(cerudenPage)
  await cerudenPage.keyboard.type(afterAgent.command)
  await cerudenPage.keyboard.press('Enter')
  await waitForTerminalOutput(cerudenPage, afterAgent.marker, 15_000)

  const afterShiftEnter = buildSplitMarkerEcho('after-shift-', 'enter')
  await cerudenPage.keyboard.press('Shift+Enter')
  await cerudenPage.keyboard.type(afterShiftEnter.command)
  await cerudenPage.keyboard.press('Enter')
  await waitForTerminalOutput(cerudenPage, afterShiftEnter.marker, 15_000)
  await expect(cerudenPage.locator('[data-testid="sortable-tab"]')).toHaveCount(tabsBeforeShell + 1)
})
