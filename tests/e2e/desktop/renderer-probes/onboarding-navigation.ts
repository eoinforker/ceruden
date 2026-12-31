import { expect, type Page } from '@playwright/test'

/** From setup's tools step, moves on and picks a plain agent in a chat or a terminal. */
export async function chooseOnboardingHelper(
  page: Page,
  surface: 'chat' | 'terminal'
): Promise<void> {
  const modal = page.locator('[data-onboarding-modal]')
  await expect(modal.getByRole('heading', { name: 'What do you already use?' })).toBeVisible()
  await modal.getByRole('button', { name: 'Continue', exact: true }).click()
  await expect(modal.getByRole('heading', { name: 'Who should help first?' })).toBeVisible()
  const option = modal.getByRole('radio', { name: new RegExp(`${surface}$`) })
  await option.click()
  await expect(option).toBeChecked()
}
