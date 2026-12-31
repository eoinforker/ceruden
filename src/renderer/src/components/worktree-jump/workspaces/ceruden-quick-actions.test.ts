import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { buildCmdJActionResults, rankCmdJMiddleResults } from '@/components/cmd-j/palette-results'
import type { CmdJQuickActionContext } from '@/components/cmd-j/quick-action-context'

const isWebClientMock = vi.hoisted(() => vi.fn(() => false))
const applyAtmosphereMock = vi.hoisted(() => vi.fn())
const openSettingsTargetMock = vi.hoisted(() => vi.fn())
const openSettingsPageMock = vi.hoisted(() => vi.fn())
const closeSettingsPageMock = vi.hoisted(() => vi.fn())
const showAiVaultSearchMock = vi.hoisted(() => vi.fn())
const updateSettingsMock = vi.hoisted(() => vi.fn())
const getStateMock = vi.hoisted(() =>
  vi.fn((): { activeView: string; settings?: { theme?: string } } => ({ activeView: 'terminal' }))
)

vi.mock('@/app-shell/platform/web-client-location', () => ({
  isWebClientLocation: isWebClientMock
}))
vi.mock('@/app-shell/appearance/atmosphere', () => ({
  ATMOSPHERES: [
    { id: 'daylight' },
    { id: 'hazel' },
    { id: 'split' },
    { id: 'north' },
    { id: 'wisteria' },
    { id: 'paper' },
    { id: 'moss' }
  ],
  applyAtmosphere: applyAtmosphereMock
}))
vi.mock('@/store/actions', () => ({
  appStoreActions: {
    openSettingsTarget: openSettingsTargetMock,
    openSettingsPage: openSettingsPageMock,
    closeSettingsPage: closeSettingsPageMock,
    showAiVaultSearch: showAiVaultSearchMock,
    updateSettings: updateSettingsMock
  }
}))
vi.mock('@/store/index', () => ({
  useAppStore: { getState: getStateMock }
}))

import { buildCerudenQuickActions } from './ceruden-quick-actions'

// oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: Ceruden actions do not read workspace-scoped context fields.
const DUMMY_CTX = {} as CmdJQuickActionContext

beforeEach(() => {
  isWebClientMock.mockReturnValue(false)
  getStateMock.mockReturnValue({ activeView: 'terminal', settings: { theme: 'system' } })
  vi.clearAllMocks()
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('buildCerudenQuickActions', () => {
  it('exposes only wired Ceruden actions and ranks them on matching queries', () => {
    const actions = buildCerudenQuickActions({
      mcpServersAvailable: true,
      openImportChats: () => {}
    })
    const ids = actions.map((action) => action.id)
    expect(ids).toEqual([
      'ceruden-open-mcp-marketplace',
      'ceruden-import-chats',
      'ceruden-open-ai-vault',
      'ceruden-atmosphere-daylight',
      'ceruden-atmosphere-hazel',
      'ceruden-atmosphere-split',
      'ceruden-atmosphere-north',
      'ceruden-atmosphere-wisteria',
      'ceruden-atmosphere-paper',
      'ceruden-atmosphere-moss'
    ])
    expect(ids.some((id) => id.includes('studio'))).toBe(false)

    const indexed = buildCmdJActionResults(actions)
    expect(
      rankCmdJMiddleResults({ query: '', settingsResults: [], actionResults: indexed })
    ).toEqual([])
    expect(
      rankCmdJMiddleResults({
        query: 'mcp marketplace',
        settingsResults: [],
        actionResults: indexed
      })[0]?.id
    ).toBe('ceruden-open-mcp-marketplace')
    expect(
      rankCmdJMiddleResults({
        query: 'import chats',
        settingsResults: [],
        actionResults: indexed
      })[0]?.id
    ).toBe('ceruden-import-chats')
    expect(
      rankCmdJMiddleResults({
        query: 'atmosphere hazel',
        settingsResults: [],
        actionResults: indexed
      })[0]?.id
    ).toBe('ceruden-atmosphere-hazel')
  })

  it('dispatches real store, dialog, and atmosphere actions and respects availability gates', async () => {
    const openImportChats = vi.fn()
    const actions = buildCerudenQuickActions({ mcpServersAvailable: true, openImportChats })
    const byId = (id: string) => actions.find((action) => action.id === id)!

    await expect(byId('ceruden-open-mcp-marketplace').run(DUMMY_CTX)).resolves.toEqual({
      status: 'ok'
    })
    expect(openSettingsTargetMock).toHaveBeenCalledWith({ pane: 'mcp-servers', repoId: null })
    expect(openSettingsPageMock).toHaveBeenCalledTimes(1)

    await expect(byId('ceruden-import-chats').run(DUMMY_CTX)).resolves.toEqual({ status: 'ok' })
    await Promise.resolve()
    expect(openImportChats).toHaveBeenCalledTimes(1)

    getStateMock.mockReturnValue({ activeView: 'settings', settings: { theme: 'system' } })
    await expect(byId('ceruden-open-ai-vault').run(DUMMY_CTX)).resolves.toEqual({ status: 'ok' })
    expect(showAiVaultSearchMock).toHaveBeenCalledTimes(1)
    expect(closeSettingsPageMock).toHaveBeenCalledTimes(1)

    await expect(byId('ceruden-atmosphere-north').run(DUMMY_CTX)).resolves.toEqual({
      status: 'ok'
    })
    expect(applyAtmosphereMock).toHaveBeenCalledWith('north', updateSettingsMock, {
      currentTheme: 'system'
    })

    isWebClientMock.mockReturnValue(true)
    const restricted = buildCerudenQuickActions({ mcpServersAvailable: false, openImportChats })
    expect(
      restricted.find((a) => a.id === 'ceruden-open-mcp-marketplace')?.isAvailable(DUMMY_CTX)
    ).toEqual({
      available: false,
      reason: 'client-action-unsupported'
    })
    expect(restricted.find((a) => a.id === 'ceruden-import-chats')?.isAvailable(DUMMY_CTX)).toEqual(
      {
        available: false,
        reason: 'client-action-unsupported'
      }
    )
    expect(
      restricted.find((a) => a.id === 'ceruden-open-ai-vault')?.isAvailable(DUMMY_CTX)
    ).toEqual({
      available: false,
      reason: 'client-action-unsupported'
    })
  })
})
