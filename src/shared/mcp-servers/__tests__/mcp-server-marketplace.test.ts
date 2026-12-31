import { describe, expect, it } from 'vitest'
import {
  BOT_TOOL_ENV_NAME_PATTERN,
  BOT_TOOL_HEADER_NAME_PATTERN,
  BOT_TOOL_NAME_PATTERN
} from '../../bot-tools'
import { BOT_MCP_APPS, botMcpAppUrl } from '../../bots/bot-mcp-apps'
import {
  MCP_SERVER_CATALOG,
  MCP_SERVER_CATALOG_CATEGORIES,
  isSafeHttpsUrl,
  mcpCatalogEntryMatchesServer,
  mcpCommandPackageMatches,
  normalizeMcpServerUrl,
  registryServerSlug
} from '../mcp-server-catalog'
import { MCP_MARKETPLACE_ENTRIES } from '../mcp-server-marketplace'

const ALLOWED_LOCAL_EXECUTABLES = new Set(['npx', 'uvx'])
const SHELL_METACHAR_PATTERN = /[;&|`$<>()\\\r\n\0]/
const SECRET_LIKE_PATTERN =
  /\b(?:ghp_|gho_|github_pat_|sk-[A-Za-z0-9]{16,}|xox[baprs]-|AKIA[0-9A-Z]{16}|AIza[0-9A-Za-z_-]{20,}|fc-[a-f0-9]{24,}|tvly-[A-Za-z0-9]{16,}|BSA[A-Za-z0-9]{20,}|pplx-[A-Za-z0-9]{20,}|re_[A-Za-z0-9]{20,})\b/

const EXPECTED_BOT_MCP_APP_IDS = [
  'vercel',
  'sentry',
  'datadog',
  'posthog',
  'cloudflare',
  'supabase',
  'neon',
  'netlify',
  'gitlab',
  'context7',
  'atlassian',
  'notion',
  'stripe',
  'clickup',
  'airtable',
  'todoist',
  'zapier',
  'granola',
  'intercom'
]

const COMMUNITY_MARKETPLACE_IDS = new Set(['kubernetes'])
const REMOVED_DCR_LESS_IDS = ['asana', 'slack', 'discord', 'hubspot', 'elevenlabs', 'pagerduty']

describe('MCP marketplace catalog', () => {
  it('leaves BOT_MCP_APPS untouched at the 19 bot-verified apps', () => {
    expect(BOT_MCP_APPS.map((app) => app.id)).toEqual(EXPECTED_BOT_MCP_APP_IDS)
  })

  it('preserves the 21 base entries in order and adds 40 net-new entries (61 total)', () => {
    expect(MCP_MARKETPLACE_ENTRIES).toHaveLength(40)
    expect(MCP_SERVER_CATALOG).toHaveLength(61)
    const baseIds = ['github', 'linear', ...EXPECTED_BOT_MCP_APP_IDS]
    for (const id of baseIds) {
      expect(MCP_SERVER_CATALOG.slice(0, 21).some((entry) => entry.id === id)).toBe(true)
    }
    for (const removedId of REMOVED_DCR_LESS_IDS) {
      expect(MCP_SERVER_CATALOG.some((entry) => entry.id === removedId)).toBe(false)
    }
    const doop = MCP_MARKETPLACE_ENTRIES.find((entry) => entry.id === 'doop')
    expect(doop).toMatchObject({
      url: 'https://doop.design/mcp',
      signIn: 'browser',
      category: 'design'
    })
    const render = MCP_MARKETPLACE_ENTRIES.find((entry) => entry.id === 'render')
    expect(render).toMatchObject({
      url: 'https://mcp.render.com/mcp',
      signIn: 'none',
      headers: [{ key: 'Authorization', value: 'Bearer ' }]
    })
    const semgrep = MCP_MARKETPLACE_ENTRIES.find((entry) => entry.id === 'semgrep')
    expect(semgrep?.url).toBe('https://semgrep.dev/api/mcp')
  })

  it('has strictly unique IDs matching BOT_TOOL_NAME_PATTERN and valid categories', () => {
    const validCategories = new Set<string>(MCP_SERVER_CATALOG_CATEGORIES)
    expect(MCP_SERVER_CATALOG_CATEGORIES).toHaveLength(10)
    const seen = new Set<string>()
    for (const entry of MCP_SERVER_CATALOG) {
      expect(entry.id).toMatch(BOT_TOOL_NAME_PATTERN)
      expect(seen.has(entry.id), `duplicate catalog id: ${entry.id}`).toBe(false)
      seen.add(entry.id)
      expect(validCategories.has(entry.category), `invalid category on ${entry.id}`).toBe(true)
      expect(entry.name.trim().length).toBeGreaterThan(0)
      expect(entry.line.trim().length).toBeGreaterThan(0)
    }
    // Every category except chat (removed DCR-less Slack & Discord) currently has at least one server.
    for (const category of MCP_SERVER_CATALOG_CATEGORIES) {
      const hasEntry = MCP_SERVER_CATALOG.some((entry) => entry.category === category)
      expect(hasEntry, `unexpected population for ${category}`).toBe(category !== 'chat')
    }
  })

  it('defines either a valid HTTPS URL (no userinfo) or a safe argv-only command for every entry', () => {
    for (const entry of MCP_SERVER_CATALOG) {
      expect(
        Boolean(entry.url) || Boolean(entry.command),
        `${entry.id} must define url or command`
      ).toBe(true)
      if (entry.url !== undefined) {
        const resolved = botMcpAppUrl({ url: entry.url, variable: entry.variable })
        const parsed = new URL(resolved)
        expect(parsed.protocol, `non-HTTPS URL on ${entry.id}`).toBe('https:')
        expect(parsed.username).toBe('')
        expect(parsed.password).toBe('')
        expect(parsed.hostname).not.toBe('localhost')
      }
      if (entry.command !== undefined) {
        expect(
          ALLOWED_LOCAL_EXECUTABLES.has(entry.command.command),
          `unexpected executable on ${entry.id}: ${entry.command.command}`
        ).toBe(true)
        expect(entry.command.args.length).toBeGreaterThan(0)
        for (const arg of entry.command.args) {
          expect(arg.trim()).toBe(arg)
          expect(SHELL_METACHAR_PATTERN.test(arg), `shell metachar in ${entry.id}: ${arg}`).toBe(
            false
          )
        }
        for (const key of entry.command.envKeys ?? []) {
          expect(key, `invalid env key on ${entry.id}: ${key}`).toMatch(BOT_TOOL_ENV_NAME_PATTERN)
        }
      }
      if (entry.docsUrl !== undefined) {
        const docs = new URL(entry.docsUrl)
        expect(docs.protocol).toBe('https:')
        expect(docs.username).toBe('')
        expect(docs.password).toBe('')
      }
      for (const header of entry.headers ?? []) {
        expect(header.key).toMatch(BOT_TOOL_HEADER_NAME_PATTERN)
        expect(header.value === '' || header.value === 'Bearer ').toBe(true)
      }
    }
  })

  it('contains zero hardcoded secrets and marks third-party kubernetes as community', () => {
    const serialized = JSON.stringify(MCP_MARKETPLACE_ENTRIES)
    expect(SECRET_LIKE_PATTERN.test(serialized)).toBe(false)
    for (const entry of MCP_MARKETPLACE_ENTRIES) {
      const expectedTier = COMMUNITY_MARKETPLACE_IDS.has(entry.id) ? 'community' : 'official'
      expect(entry.verified, `unexpected trust tier on ${entry.id}`).toBe(expectedTier)
      expect(entry.docsUrl).toBeTruthy()
    }
  })

  it('normalizes slugs, canonical URLs, safe HTTPS links, and catalog server matching', () => {
    expect(registryServerSlug('com.foo/_bar')).toBe('bar')
    expect(registryServerSlug(`com.foo/${'a'.repeat(80)}`)).toHaveLength(48)
    expect(normalizeMcpServerUrl('https://MCP.FIGMA.COM:443/mcp///')).toBe(
      'https://mcp.figma.com/mcp'
    )
    expect(isSafeHttpsUrl('https://example.com/docs')).toBe(true)
    expect(isSafeHttpsUrl('http://example.com/docs')).toBe(false)
    expect(isSafeHttpsUrl('https://user@example.com/docs')).toBe(false)
    expect(isSafeHttpsUrl('javascript:alert(1)')).toBe(false)

    expect(mcpCommandPackageMatches('npx -y @playwright/mcp@1.2.3', 'npx', '@playwright/mcp')).toBe(
      true
    )
    expect(mcpCommandPackageMatches('npx -y other-pkg@1.2.3', 'npx', '@playwright/mcp')).toBe(false)
    expect(mcpCommandPackageMatches('uvx mcp_clickhouse==0.4.0', 'uvx', 'mcp-clickhouse')).toBe(
      true
    )

    const figma = MCP_SERVER_CATALOG.find((entry) => entry.id === 'figma')!
    expect(
      mcpCatalogEntryMatchesServer(figma, {
        detail: 'https://MCP.FIGMA.COM:443/mcp/',
        transport: 'http'
      })
    ).toBe(true)
    expect(
      mcpCatalogEntryMatchesServer(figma, { detail: 'https://evil.example/mcp', transport: 'http' })
    ).toBe(false)
    expect(
      mcpCatalogEntryMatchesServer(figma, {
        detail: 'npx -y @playwright/mcp',
        transport: 'command'
      })
    ).toBe(false)

    const playwright = MCP_SERVER_CATALOG.find((entry) => entry.id === 'playwright')!
    expect(
      mcpCatalogEntryMatchesServer(playwright, {
        detail: 'npx -y @playwright/mcp@0.1.0',
        transport: 'command'
      })
    ).toBe(true)
  })
})
