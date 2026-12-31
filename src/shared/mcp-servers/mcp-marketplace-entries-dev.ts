// Verified first-party MCP marketplace entries for design, browser, and coding workflows.
import type { McpServerCatalogEntry } from './mcp-registry-types'

export const MCP_MARKETPLACE_DEV_ENTRIES: readonly McpServerCatalogEntry[] = [
  {
    id: 'figma',
    name: 'Figma',
    line: 'Inspect design files, components and variables',
    url: 'https://mcp.figma.com/mcp',
    signIn: 'browser',
    category: 'design',
    verified: 'official',
    docsUrl: 'https://github.com/figma/mcp-server-guide',
    keywords: ['ui', 'ux', 'design', 'tokens', 'frames', 'prototype']
  },
  {
    id: 'framer',
    name: 'Framer',
    line: 'Read and update Framer sites and CMS content',
    url: 'https://mcp.framer.com/mcp',
    signIn: 'browser',
    category: 'design',
    verified: 'official',
    docsUrl: 'https://www.framer.com/developers/',
    keywords: ['website', 'design', 'cms', 'landing']
  },
  {
    id: 'webflow',
    name: 'Webflow',
    line: 'Manage Webflow sites, collections and components',
    url: 'https://mcp.webflow.com/mcp',
    signIn: 'browser',
    category: 'design',
    verified: 'official',
    docsUrl: 'https://github.com/webflow/mcp-server',
    keywords: ['cms', 'website', 'design', 'publish']
  },
  {
    id: 'doop',
    name: 'Doop',
    line: 'Inspect and edit collaborative HTML artboard canvases',
    url: 'https://doop.design/mcp',
    signIn: 'browser',
    category: 'design',
    verified: 'official',
    docsUrl: 'https://github.com/doop-design/doop',
    keywords: ['design', 'canvas', 'artboard', 'html', 'ui']
  },
  {
    id: 'playwright',
    name: 'Playwright',
    line: 'Automate browsers, capture snapshots and test pages',
    command: { command: 'npx', args: ['-y', '@playwright/mcp'] },
    signIn: 'none',
    category: 'browser',
    verified: 'official',
    docsUrl: 'https://github.com/microsoft/playwright-mcp',
    keywords: ['e2e', 'testing', 'chromium', 'automation', 'microsoft']
  },
  {
    id: 'chrome-devtools',
    name: 'Chrome DevTools',
    line: 'Inspect live DOM, network, console and performance',
    command: { command: 'npx', args: ['-y', 'chrome-devtools-mcp'] },
    signIn: 'none',
    category: 'browser',
    verified: 'official',
    docsUrl: 'https://github.com/ChromeDevTools/chrome-devtools-mcp',
    keywords: ['debug', 'chrome', 'dom', 'network', 'profiling']
  },
  {
    id: 'firecrawl',
    name: 'Firecrawl',
    line: 'Crawl, scrape and extract structured web pages',
    url: 'https://mcp.firecrawl.dev/v2/mcp',
    signIn: 'none',
    category: 'browser',
    verified: 'official',
    docsUrl: 'https://github.com/firecrawl/firecrawl-mcp-server',
    keywords: ['scrape', 'crawl', 'markdown', 'web']
  },
  {
    id: 'browserbase',
    name: 'Browserbase',
    line: 'Run headless cloud browser sessions remotely',
    command: {
      command: 'npx',
      args: ['-y', '@browserbasehq/mcp-server-browserbase'],
      envKeys: ['BROWSERBASE_API_KEY', 'BROWSERBASE_PROJECT_ID', 'GEMINI_API_KEY']
    },
    signIn: 'none',
    category: 'browser',
    verified: 'official',
    docsUrl: 'https://github.com/browserbase/mcp-server-browserbase',
    keywords: ['cloud browser', 'headless', 'stagehand', 'automation']
  },
  {
    id: 'deepwiki',
    name: 'DeepWiki',
    line: 'Read generated docs and ask about GitHub repositories',
    url: 'https://mcp.deepwiki.com/mcp',
    signIn: 'none',
    category: 'coding',
    verified: 'official',
    docsUrl: 'https://docs.devin.ai/work-with-devin/deepwiki-mcp',
    keywords: ['wiki', 'repo', 'docs', 'architecture', 'devin']
  },
  {
    id: 'circleci',
    name: 'CircleCI',
    line: 'Inspect pipelines, build failures and CI workflows',
    url: 'https://mcp.circleci.com/v1/mcp',
    signIn: 'browser',
    category: 'coding',
    verified: 'official',
    docsUrl: 'https://circleci.com/docs/',
    keywords: ['ci', 'cd', 'pipelines', 'builds', 'tests']
  },
  {
    id: 'semgrep',
    name: 'Semgrep',
    line: 'Scan code for security findings and supply-chain issues',
    url: 'https://semgrep.dev/api/mcp',
    signIn: 'browser',
    category: 'coding',
    verified: 'official',
    docsUrl: 'https://docs.semgrep.dev/mcp/overview',
    keywords: ['security', 'sast', 'vulnerabilities', 'audit']
  },
  {
    id: 'snyk',
    name: 'Snyk',
    line: 'Check dependencies, containers and code for vulnerabilities',
    command: { command: 'npx', args: ['-y', 'snyk', 'mcp', '-t', 'stdio'] },
    signIn: 'none',
    category: 'coding',
    verified: 'official',
    docsUrl: 'https://github.com/snyk/studio-mcp',
    keywords: ['security', 'cve', 'dependencies', 'sca']
  },
  {
    id: 'shopify-dev',
    name: 'Shopify Dev',
    line: 'Search Shopify API docs and validate GraphQL schemas',
    command: { command: 'npx', args: ['-y', '@shopify/dev-mcp'] },
    signIn: 'none',
    category: 'coding',
    verified: 'official',
    docsUrl: 'https://shopify.dev/docs/apps/build/devmcp',
    keywords: ['commerce', 'graphql', 'storefront', 'admin api']
  },
  {
    id: 'memory',
    name: 'Memory',
    line: 'Store persistent facts in a local knowledge graph',
    command: { command: 'npx', args: ['-y', '@modelcontextprotocol/server-memory'] },
    signIn: 'none',
    category: 'coding',
    verified: 'official',
    docsUrl: 'https://github.com/modelcontextprotocol/servers',
    keywords: ['knowledge graph', 'notes', 'mcp', 'reference']
  },
  {
    id: 'sequential-thinking',
    name: 'Sequential Thinking',
    line: 'Break complex problems into structured reasoning steps',
    command: { command: 'npx', args: ['-y', '@modelcontextprotocol/server-sequential-thinking'] },
    signIn: 'none',
    category: 'coding',
    verified: 'official',
    docsUrl: 'https://github.com/modelcontextprotocol/servers',
    keywords: ['planning', 'reasoning', 'mcp', 'reference']
  }
]
