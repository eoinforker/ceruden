import { join } from 'node:path'
import type { ElectronApplication, Page } from '@playwright/test'
import { test } from '../desktop/electron-fixtures/ceruden-app'
import { expect } from '@playwright/test'
import { chooseOnboardingHelper } from '../desktop/renderer-probes/onboarding-navigation'
import {
  ensureTerminalVisible,
  waitForActiveWorktree,
  waitForSessionReady
} from '../desktop/renderer-probes/store'
import { focusActiveTerminalInput, waitForActivePanePtyId } from '../terminal/input/terminal'
import {
  waitForActiveTerminalManager,
  waitForTerminalOutput
} from '../terminal/layout/terminal-pane-operations'
import { getTerminalContent } from '../terminal/layout/terminal-pane-identity'
import {
  configureGoldenStubAgent,
  getGoldenStubAgentLaunchEnv,
  GOLDEN_STUB_EXIT_MARKER,
  GOLDEN_STUB_READY_MARKER
} from './golden-stub-agent'

test.use({
  dismissOnboarding: false,
  seedTestRepo: false,
  launchEnv: getGoldenStubAgentLaunchEnv(),
  screenshot: 'off',
  trace: { mode: 'retain-on-failure', screenshots: false, snapshots: false }
})

async function completeOnboarding(page: Page): Promise<void> {
  const modal = page.locator('[data-onboarding-modal]')
  await modal.getByRole('button', { name: 'Continue', exact: true }).click()
  await expect(modal.getByRole('heading', { name: 'What should it do first?' })).toBeVisible()
  await modal.getByRole('button', { name: 'Start', exact: true }).click()
  await expect(page.locator('[data-onboarding-overlay]')).toHaveCount(0)
  await expect(page.getByRole('dialog', { name: /Add a project/i })).toHaveCount(0)
}

async function assertSettingsBoundary(page: Page): Promise<void> {
  const { before, after, consent } = await page.evaluate(async () => {
    const before = (await window.api.settings.get()).telemetry!
    const after = await window.api.settings.set({
      telemetry: {
        ...before,
        installId: 'renderer',
        optedIn: false,
        onboardingAgentSurfaceCohort: 'control'
      },
      theme: 'dark'
    })
    await window.api.telemetrySetOptIn(false)
    return { before, after, consent: (await window.api.settings.get()).telemetry }
  })
  expect(after.theme).toBe('dark')
  expect(after.telemetry).toEqual(before)
  expect(consent).toMatchObject({
    installId: before.installId,
    onboardingAgentSurfaceCohort: 'treatment',
    optedIn: false
  })
}

async function assertHydrationGuard(page: Page): Promise<void> {
  const before = await page.evaluate(() => window.api.onboarding.get())
  await page.keyboard.press('Escape')
  const skip = page
    .getByRole('dialog', { name: 'Skip onboarding?' })
    .getByRole('button', { name: 'Skip', exact: true })
  await expect(skip).toBeVisible()
  await skip.evaluate((button) => {
    window.__store!.setState({ settings: null })
    // Click before React can unmount the confirmation.
    if (button instanceof HTMLButtonElement) {
      button.click()
    }
  })
  await expect(page.getByRole('button', { name: 'Retry' })).toBeVisible()
  await expect(skip).toHaveCount(0)
  await page.keyboard.press('Escape')
  await page.keyboard.press(process.platform === 'darwin' ? 'Meta+Enter' : 'Control+Enter')
  expect(await page.evaluate(() => window.api.onboarding.get())).toEqual(before)
  await page.getByRole('button', { name: 'Retry' }).click()
  await expect(page.getByRole('heading', { name: 'What are you working on?' })).toBeVisible()
}

async function assertBoundaryRetryGuard(page: Page): Promise<void> {
  const before = await page.evaluate(() => window.api.onboarding.get())
  await expect
    .poll(() => page.evaluate(() => Boolean(window.__store!.getState().activeCerudenProfileId)))
    .toBe(true)
  const profileId = await page.evaluate(() => window.__store!.getState().activeCerudenProfileId)
  await page.evaluate(() => {
    const store = window.__store!
    const { repos } = store.getState()
    // Other surfaces read the same list. Inject the failure only inside the lazy onboarding chunk.
    const failing = new Proxy([...repos], {
      get(target, key, receiver) {
        if (
          key === 'filter' &&
          new Error('Locate the onboarding renderer').stack?.includes('OnboardingFlow')
        ) {
          throw new Error('Isolated onboarding render failure')
        }
        return Reflect.get(target, key, receiver)
      }
    })
    store.setState({ repos: failing })
  })
  const boundary = page
    .getByRole('alert', { includeHidden: true })
    .filter({ hasText: 'Onboarding hit an error.' })
  await expect(boundary).toBeVisible()
  await page.getByRole('button', { name: 'Don’t send', exact: true }).click()
  await page.evaluate(() =>
    window.__store!.setState(({ repos }) => ({ settings: null, repos: [...repos] }))
  )
  await boundary.getByRole('button', { name: 'Retry', exact: true }).click()

  const settingsError = page.getByText('Could not load your settings.', { exact: true })
  const progress = page.getByRole('button', { name: /^Go to onboarding step/ })
  await expect(settingsError).toBeVisible()
  await expect(progress).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Set up later', exact: true })).toHaveCount(0)
  await page.keyboard.press('Escape')
  await page.keyboard.press(process.platform === 'darwin' ? 'Meta+Enter' : 'Control+Enter')
  await expect(
    page
      .getByRole('dialog', { name: 'Skip onboarding?' })
      .getByRole('button', { name: 'Skip', exact: true })
  ).toHaveCount(0)
  expect(await page.evaluate(() => window.api.onboarding.get())).toEqual(before)

  await page.evaluate(() =>
    window.__store!.setState({ activeCerudenProfileId: 'other-test-profile' })
  )
  await expect(page.getByRole('heading', { name: 'What are you working on?' })).toBeVisible()
  await page.evaluate(
    (activeCerudenProfileId) => window.__store!.setState({ activeCerudenProfileId }),
    profileId
  )
  await expect(settingsError).toBeVisible()
  await page.getByRole('button', { name: 'Retry', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'What are you working on?' })).toBeVisible()
}

async function assertPreferenceWriteFailure(page: Page): Promise<void> {
  const onboarding = await page.evaluate(() => window.api.onboarding.get())
  await page.evaluate(() => {
    const store = window.__store!
    const { updateSettingsOrThrow } = store.getState()
    store.setState({
      updateSettingsOrThrow: async (updates, onAcknowledged) => {
        if (updates.defaultTuiAgent) {
          store.setState({ updateSettingsOrThrow })
          throw new Error('Isolated test preference write failure')
        }
        await updateSettingsOrThrow(updates, onAcknowledged)
      }
    })
  })
  const modal = page.locator('[data-onboarding-modal]')
  await modal.getByRole('button', { name: 'Continue', exact: true }).click()
  await modal.getByRole('button', { name: 'Start', exact: true }).click()
  await expect(page.getByText('Could not save progress', { exact: true })).toBeVisible()
  await expect(modal.getByRole('heading', { name: 'What should it do first?' })).toBeVisible()
  expect(await page.evaluate(() => window.api.onboarding.get())).toEqual(onboarding)
}

async function assertLiveHomeTerminal(electronApp: ElectronApplication, cerudenPage: Page) {
  const homePath = await electronApp.evaluate(({ app }) => app.getPath('home'))
  await waitForActiveWorktree(cerudenPage)
  await ensureTerminalVisible(cerudenPage, 30_000)
  await waitForActiveTerminalManager(cerudenPage, 30_000)
  const ptyId = await waitForActivePanePtyId(cerudenPage, 30_000)
  await expect.poll(() => cerudenPage.evaluate((id) => window.api.pty.hasPty(id), ptyId)).toBe(true)
  await waitForTerminalOutput(cerudenPage, GOLDEN_STUB_READY_MARKER, 30_000)
  await focusActiveTerminalInput(cerudenPage)
  await cerudenPage.keyboard.type('exit')
  await cerudenPage.keyboard.press('Enter')
  await waitForTerminalOutput(cerudenPage, GOLDEN_STUB_EXIT_MARKER, 30_000)

  const marker = `ceruden-e2e-fresh-${Date.now()}`
  await focusActiveTerminalInput(cerudenPage)
  await cerudenPage.keyboard.type(`echo ${marker}`)
  await cerudenPage.keyboard.press('Enter')
  await expect
    .poll(async () => (await getTerminalContent(cerudenPage)).split(marker).length - 1, {
      message: 'marker should appear in both the echoed command and command output'
    })
    .toBeGreaterThanOrEqual(2)

  const begin = `ceruden-cwd-begin-${Date.now()}`
  const end = `ceruden-cwd-end-${Date.now()}`
  const normalizePath = (value: string): string => {
    const normalized = value.trim().replaceAll('\\', '/')
    const withoutTrailingSeparator =
      normalized.length > 1 ? normalized.replace(/\/+$/, '') : normalized
    return process.platform === 'win32'
      ? withoutTrailingSeparator.toLowerCase()
      : withoutTrailingSeparator
  }
  await focusActiveTerminalInput(cerudenPage)
  await cerudenPage.keyboard.type(`echo "${begin}$(pwd)${end}"`)
  await cerudenPage.keyboard.press('Enter')
  await expect
    .poll(
      async () => {
        const content = await getTerminalContent(cerudenPage)
        return [...content.matchAll(new RegExp(`${begin}(.*?)${end}`, 'gs'))].map((match) =>
          normalizePath(match[1].replace(/[\r\n]/g, ''))
        )
      },
      { message: 'fresh terminal should start in the Home project' }
    )
    .toContain(normalizePath(join(homePath, 'ceruden', 'projects', 'Home')))
}

for (const arm of ['control', 'treatment'] as const) {
  test.describe(arm, () => {
    test.use({ cerudenAppExtraEnv: { CERUDEN_E2E_ONBOARDING_AGENT_SURFACE_ARM: arm } })

    test('fresh profile opens a live Home terminal @golden', async ({
      electronApp,
      cerudenPage
    }) => {
      await waitForSessionReady(cerudenPage)
      const modal = cerudenPage.locator('[data-onboarding-modal]')
      const title = modal.getByRole('heading', { name: 'What are you working on?' })
      await expect(title).toBeVisible({ timeout: 30_000 })
      const telemetry = await cerudenPage.evaluate(
        async () => (await window.api.settings.get()).telemetry
      )
      expect(telemetry?.onboardingAgentSurfaceCohort).toBe(arm)
      const surfaceBefore = await cerudenPage.evaluate(
        async () => (await window.api.settings.get()).agentDefaultSurface
      )
      if (arm === 'treatment') {
        await assertHydrationGuard(cerudenPage)
        await assertBoundaryRetryGuard(cerudenPage)
      }
      await configureGoldenStubAgent(cerudenPage)
      await modal.getByRole('button', { name: /^Start from nothing\b/ }).click()
      await chooseOnboardingHelper(cerudenPage, 'terminal')
      if (arm === 'treatment') {
        await assertPreferenceWriteFailure(cerudenPage)
        // Jumping back changes no setting, and keeps the helper that was picked.
        await modal.getByRole('button', { name: /^Go to onboarding step 3:/ }).click()
        await expect(modal.getByRole('radio', { name: /terminal$/ })).toBeChecked()
      }
      expect(
        await cerudenPage.evaluate(
          async () => (await window.api.settings.get()).agentDefaultSurface
        )
      ).toBe(surfaceBefore)
      await completeOnboarding(cerudenPage)
      await assertLiveHomeTerminal(electronApp, cerudenPage)
      if (arm === 'treatment') {
        await assertSettingsBoundary(cerudenPage)
      }
    })
  })
}
