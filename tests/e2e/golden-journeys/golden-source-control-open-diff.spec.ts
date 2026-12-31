import { realpathSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { test } from '../desktop/electron-fixtures/ceruden-app'
import { expect } from '@playwright/test'
import {
  cleanupGoldenWorktree,
  createGoldenWorktree,
  GOLDEN_ADDED_LINE,
  GOLDEN_CHANGED_PATH,
  GOLDEN_REMOVED_LINE,
  openGoldenSourceControl,
  seedGoldenSourceEdit
} from './golden-source-control'
import { waitForSessionReady } from '../desktop/renderer-probes/store'

test('@golden opens an unstaged file diff from Source Control', async ({
  cerudenPage,
  testRepoPath,
  registerPostElectronShutdownCleanup
}) => {
  const fixture = createGoldenWorktree(testRepoPath, 'open-diff')
  registerPostElectronShutdownCleanup(async () => cleanupGoldenWorktree(testRepoPath, fixture))
  seedGoldenSourceEdit(fixture.worktreePath)

  await waitForSessionReady(cerudenPage)
  await openGoldenSourceControl(cerudenPage, testRepoPath, fixture)

  const changedFile = cerudenPage
    .locator('[data-testid="source-control-entry"]')
    .filter({ hasText: path.basename(GOLDEN_CHANGED_PATH) })
  await expect(changedFile).toBeVisible({ timeout: 15_000 })
  await changedFile.click()

  await expect(cerudenPage.locator('.monaco-diff-editor')).toBeVisible({ timeout: 20_000 })
  await expect(
    cerudenPage
      .locator('.original-in-monaco-diff-editor .view-line')
      .filter({ hasText: GOLDEN_REMOVED_LINE })
  ).toBeVisible()
  await expect(
    cerudenPage
      .locator('.modified-in-monaco-diff-editor .view-line')
      .filter({ hasText: GOLDEN_ADDED_LINE })
  ).toBeVisible()
  await expect(cerudenPage.locator('.editor-header-path').first()).toHaveAttribute(
    'title',
    `${realpathSync(path.join(fixture.worktreePath, GOLDEN_CHANGED_PATH)).replaceAll('\\', '/')} (diff)`
  )

  const probe = cerudenPage.getByRole('button', { name: /Source Control/ })
  await probe.focus()
  await expect(probe).toBeFocused()
})

test('@golden keeps the sticky file filter in place while collapsing a section', async ({
  cerudenPage,
  testRepoPath,
  registerPostElectronShutdownCleanup
}) => {
  const fixture = createGoldenWorktree(testRepoPath, 'filter-collapse')
  registerPostElectronShutdownCleanup(async () => cleanupGoldenWorktree(testRepoPath, fixture))
  for (let file = 0; file < 40; file++) {
    writeFileSync(
      path.join(fixture.worktreePath, `settings-${file}.ts`),
      'export const value = 1\n'
    )
  }
  await cerudenPage.setViewportSize({ width: 1000, height: 720 })
  await waitForSessionReady(cerudenPage)
  await openGoldenSourceControl(cerudenPage, testRepoPath, fixture)
  const search = cerudenPage.getByTestId('source-control-filter-toggle')
  await search.click()
  const input = cerudenPage.getByTestId('source-control-filter-input')
  await input.fill('settings-')

  const header = cerudenPage.locator('[data-file-list-header]')
  const expanded = cerudenPage.getByRole('button', { name: /^Changes\b/i, expanded: true })
  const collapsed = cerudenPage.getByRole('button', { name: /^Changes\b/i, expanded: false })
  await expect(expanded).toBeVisible()
  const geometry = await header.evaluate((node) => {
    const scroller = node.parentElement!
    scroller.scrollTop = 0
    return {
      naturalOffset: node.getBoundingClientRect().top - scroller.getBoundingClientRect().top,
      maxScrollTop: scroller.scrollHeight - scroller.clientHeight
    }
  })
  const pinnedScroll = Math.ceil(geometry.naturalOffset + 16)
  expect(geometry.maxScrollTop).toBeGreaterThan(pinnedScroll)
  const scrollTo = (top: number) =>
    header.evaluate(
      (node, offset) =>
        new Promise<void>((resolve) => {
          const scroller = node.parentElement!
          if (scroller.scrollTop === offset) {
            resolve()
          } else {
            scroller.addEventListener('scroll', () => resolve(), { once: true })
            scroller.scrollTop = offset
          }
        }),
      top
    )
  await scrollTo(pinnedScroll - 8)
  const headerTop = (await header.boundingBox())!.y
  // Confirm we're pinned by scrolling farther and checking the header's actual position.
  await scrollTo(pinnedScroll)
  await expect.poll(async () => (await header.boundingBox())!.y).toBe(headerTop)
  await expanded.click()
  await expect(collapsed).toBeVisible()
  await expect(input).toHaveValue('settings-')
  await expect.poll(async () => (await header.boundingBox())!.y).toBe(headerTop)

  await collapsed.click()
  await scrollTo(Math.round(geometry.naturalOffset / 2))
  const unpinnedTop = (await header.boundingBox())!.y
  expect(unpinnedTop).toBeGreaterThan(headerTop)
  await expanded.click()
  await expect(collapsed).toBeVisible()
  await expect.poll(async () => (await header.boundingBox())!.y).toBe(unpinnedTop)

  await cerudenPage.getByRole('button', { name: 'Clear and close filter' }).click()
  await expect(search).toBeFocused()
  const closedTop = (await header.boundingBox())!.y
  expect(closedTop).toBeGreaterThan(unpinnedTop)
  await search.press('Enter')
  await expect(input).toBeFocused()
  await expect.poll(async () => (await header.boundingBox())!.y).toBe(closedTop)
})
