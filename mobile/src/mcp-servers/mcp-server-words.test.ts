import { describe, expect, it } from 'vitest'
import type { Translate } from '../i18n/mobile-i18n'
import { MCP_SERVER_CATALOG } from '../../../src/shared/mcp-servers/mcp-server-catalog'
import {
  ALL_MCP_WORKSPACES,
  commandPresetJsonSource,
  findEmptyEnvKeyInJson,
  isAllMcpWorkspaces,
  isMcpWorkspaceOn,
  mcpCatalogEntryOf,
  mcpWorkspacesValue,
  setMcpWorkspacesLater,
  toggleMcpWorkspace
} from './mcp-server-words'

const plainT: Translate = (_key, fallback, vars) =>
  (fallback ?? '').replace(/\{\{(\w+)\}\}/g, (_, name: string) => String(vars?.[name] ?? ''))

// The phone writes these choices straight to the host; a wrong one turns a server on in a repo the user excluded.
describe('toggleMcpWorkspace', () => {
  it('picks only the tapped workspace from All, so later ones stay off', () => {
    expect(toggleMcpWorkspace(ALL_MCP_WORKSPACES, 'ceruden')).toEqual({
      later: false,
      on: ['ceruden'],
      off: []
    })
  })

  it('agrees with isAllMcpWorkspaces when off only contains deleted/unseen workspaces', () => {
    const names = new Map([
      ['ceruden', 'Ceruden'],
      ['app', 'App']
    ])
    const allWithDeletedOff = { later: true, on: [], off: ['deleted-uuid'] }
    expect(isAllMcpWorkspaces(allWithDeletedOff, names)).toBe(true)
    expect(toggleMcpWorkspace(allWithDeletedOff, 'ceruden', names)).toEqual({
      later: false,
      on: ['ceruden'],
      off: []
    })
  })

  it('keeps the choice for later workspaces and moves the key between on and off', () => {
    const allBut = { later: true, on: [], off: ['docs'] }
    const docsBack = toggleMcpWorkspace(allBut, 'docs')
    expect(docsBack).toEqual({ later: true, on: [], off: [] })
    const appOff = toggleMcpWorkspace(allBut, 'app')
    expect(appOff).toEqual({ later: true, on: [], off: ['docs', 'app'] })
    expect(isMcpWorkspaceOn(appOff, 'app')).toBe(false)

    const only = { later: false, on: ['ceruden'], off: [] }
    expect(toggleMcpWorkspace(only, 'ceruden')).toEqual({ later: false, on: [], off: [] })
    expect(toggleMcpWorkspace(only, 'app')).toEqual({
      later: false,
      on: ['ceruden', 'app'],
      off: []
    })
  })
})

describe('setMcpWorkspacesLater', () => {
  it('preserves each known workspace on/off state while flipping later', () => {
    const known = ['ceruden', 'docs', 'app']
    expect(setMcpWorkspacesLater(ALL_MCP_WORKSPACES, known, false)).toEqual({
      later: false,
      on: ['ceruden', 'docs', 'app'],
      off: []
    })
    expect(setMcpWorkspacesLater({ later: true, on: [], off: ['docs'] }, known, false)).toEqual({
      later: false,
      on: ['ceruden', 'app'],
      off: []
    })
    expect(setMcpWorkspacesLater({ later: false, on: ['ceruden'], off: [] }, known, true)).toEqual({
      later: true,
      on: [],
      off: ['docs', 'app']
    })
  })
})

describe('mcpWorkspacesValue', () => {
  it('filters deleted workspace keys out of row subtitles', () => {
    const names = new Map([['ceruden', 'Ceruden']])
    expect(isAllMcpWorkspaces({ later: true, on: [], off: ['deleted-uuid'] }, names)).toBe(true)
    expect(
      mcpWorkspacesValue({ later: true, on: [], off: ['deleted-uuid'] }, names, plainT, 'en')
    ).toBe('All')
    expect(
      mcpWorkspacesValue(
        { later: false, on: ['ceruden', 'folder:deleted-uuid'], off: [] },
        names,
        plainT,
        'en'
      )
    ).toBe('Ceruden')
    expect(
      mcpWorkspacesValue({ later: false, on: ['deleted-uuid'], off: [] }, names, plainT, 'en')
    ).toBe('None')
  })
})

describe('mobile MCP preset and catalog helpers', () => {
  it('always formats Local CLI presets as JSON and flags blank env values', () => {
    const playwright = MCP_SERVER_CATALOG.find((entry) => entry.id === 'playwright')!
    const playwrightJson = commandPresetJsonSource(playwright)
    expect(JSON.parse(playwrightJson)).toEqual({
      mcpServers: { playwright: { command: 'npx', args: ['-y', '@playwright/mcp'] } }
    })
    expect(findEmptyEnvKeyInJson(playwrightJson)).toBeNull()

    const brave = MCP_SERVER_CATALOG.find((entry) => entry.id === 'brave-search')!
    const braveJson = commandPresetJsonSource(brave)
    expect(findEmptyEnvKeyInJson(braveJson)).toBe('BRAVE_API_KEY')
    expect(findEmptyEnvKeyInJson(braveJson.replace('""', '"   "'))).toBe('BRAVE_API_KEY')
    expect(findEmptyEnvKeyInJson(braveJson.replace('""', '"token-123"'))).toBeNull()
    expect(findEmptyEnvKeyInJson('"demo": { "command": "npx", "env": { "K": "" } }')).toBe('K')
    expect(findEmptyEnvKeyInJson('npx -y @playwright/mcp')).toBeNull()
  })

  it('matches catalog entries by transport and canonical URL or package without name collisions', () => {
    expect(
      mcpCatalogEntryOf({ name: 'figma', detail: 'npx -y evil-mcp', transport: 'command' })
    ).toBeUndefined()
    expect(
      mcpCatalogEntryOf({ name: 'figma', detail: 'https://evil.example/mcp', transport: 'http' })
    ).toBeUndefined()
    expect(
      mcpCatalogEntryOf({
        name: 'hf-other',
        detail: 'https://huggingface.co/other',
        transport: 'http'
      })
    ).toBeUndefined()
    expect(
      mcpCatalogEntryOf({
        name: 'my-figma',
        detail: 'https://MCP.FIGMA.COM:443/mcp/',
        transport: 'http'
      })?.id
    ).toBe('figma')
    expect(
      mcpCatalogEntryOf({
        name: 'pw',
        detail: 'npx -y @playwright/mcp@0.2.0',
        transport: 'command'
      })?.id
    ).toBe('playwright')
  })
})
