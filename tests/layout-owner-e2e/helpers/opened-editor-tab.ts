import { expect, type Page } from '@playwright/test'

/** The server confirms a new editor tab after the open call returns. */
export async function waitForEditorTabId(
  page: Page,
  worktreeId: string,
  fileId: string | null
): Promise<string> {
  const readId = () =>
    page.evaluate(
      ({ worktreeId, fileId }) =>
        (window.__store!.getState().unifiedTabsByWorktree[worktreeId] ?? []).find(
          (tab) => tab.entityId === fileId
        )?.id ?? null,
      { worktreeId, fileId }
    )
  await expect
    .poll(readId, { timeout: 30_000, message: 'Desktop never showed the opened editor tab' })
    .not.toBeNull()
  return (await readId())!
}
