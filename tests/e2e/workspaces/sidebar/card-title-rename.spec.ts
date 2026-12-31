import type { Page } from '@playwright/test'
import { expect } from '@playwright/test'
import { test } from '../../desktop/electron-fixtures/ceruden-app'
import { waitForActiveWorktree, waitForSessionReady } from '../../desktop/renderer-probes/store'
import { dismissSetupScriptPrompts } from './sidebar-setup-prompt'

test.beforeEach(async ({ cerudenPage }) => {
  await cerudenPage.setViewportSize({ width: 1440, height: 900 })
  await waitForSessionReady(cerudenPage)
  await waitForActiveWorktree(cerudenPage)
  // New-style cards wrap the title in the details hover.
  await cerudenPage.evaluate(() =>
    window.__store!.getState().updateSettings({ experimentalNewWorktreeCardStyle: true })
  )
})

async function renameByDoubleClick(page: Page, from: string, to: string): Promise<void> {
  const sidebar = page.locator('#workspace-list-region')
  await sidebar.getByText(from, { exact: true }).first().dblclick()
  const input = page.getByRole('textbox', { name: 'Rename workspace' })
  await expect(input).toBeFocused()
  await input.fill(to)
  await input.press('Enter')
  await expect(input).toHaveCount(0)
  await expect(sidebar.getByText(to, { exact: true })).toBeVisible()
}

// Renaming shuts the details hover; dropping it instead would remount the title and end the rename.
test('double-click renames the active new-style card', async ({ cerudenPage }) => {
  await renameByDoubleClick(cerudenPage, 'main', 'renamed-active-card')
})

// The first click wakes a sleeping workspace; un-dimming it must not remount the title mid-rename.
test('double-click renames a sleeping new-style card', async ({ cerudenPage }) => {
  const sidebar = cerudenPage.locator('#workspace-list-region')
  await expect(
    sidebar.locator('[data-worktree-sleeping-dim]').getByText('e2e-secondary', { exact: true })
  ).toBeVisible()
  await renameByDoubleClick(cerudenPage, 'e2e-secondary', 'renamed-sleeping-card')
})

test('Escape restores focus to the remounted tooltip trigger for a truncated title', async ({
  cerudenPage: page
}) => {
  await dismissSetupScriptPrompts(page)
  await page.evaluate(async () => {
    const state = window.__store!.getState()
    state.setSidebarWidth(220)
    await state.updateSettings({ experimentalNewWorktreeCardStyle: false })
  })
  const name = 'A long workspace title for the sidebar focus regression'
  await renameByDoubleClick(page, 'main', name)
  // Leave the terminal: it reclaims focus on the title click, so Escape would rightly return there.
  await page.getByText('README.md', { exact: true }).first().dblclick()
  await expect(page.getByRole('heading', { name: 'Ceruden E2E Test Repo' })).toBeVisible()

  const sidebar = page.getByRole('listbox', { name: 'Worktrees' })
  const title = sidebar
    .locator('[data-worktree-title-inline-rename][data-slot="tooltip-trigger"]')
    .filter({ hasText: name })
  await title.dblclick()
  const input = page.getByRole('textbox', { name: 'Rename workspace' })
  await expect(input).toBeFocused()
  await input.fill('Discard this draft')
  await input.press('Escape')

  await expect(title).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(title).not.toBeFocused()
  await expect(sidebar.locator(':focus')).toHaveCount(1)
})
