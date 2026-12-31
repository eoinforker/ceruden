// Verified first-party MCP marketplace entries for search, docs, and business apps.
import type { McpServerCatalogEntry } from './mcp-registry-types'

export const MCP_MARKETPLACE_APPS_ENTRIES: readonly McpServerCatalogEntry[] = [
  {
    id: 'exa',
    name: 'Exa',
    line: 'Run semantic web search and fetch code context',
    url: 'https://mcp.exa.ai/mcp',
    signIn: 'browser',
    category: 'search',
    verified: 'official',
    docsUrl: 'https://github.com/exa-labs/exa-mcp-server',
    keywords: ['web search', 'neural', 'research', 'code']
  },
  {
    id: 'tavily',
    name: 'Tavily',
    line: 'Search the web, extract pages and gather research',
    url: 'https://mcp.tavily.com/mcp/',
    signIn: 'browser',
    category: 'search',
    verified: 'official',
    docsUrl: 'https://github.com/tavily-ai/tavily-mcp',
    keywords: ['web search', 'extract', 'research']
  },
  {
    id: 'contextdev',
    name: 'Context.dev',
    line: 'Search the live web and read pages with source links',
    url: 'https://mcp.context.dev/mcp',
    signIn: 'browser',
    category: 'search',
    verified: 'official',
    docsUrl: 'https://docs.context.dev/install-mcp',
    keywords: ['web search', 'citations', 'sources', 'docs']
  },
  {
    id: 'brave-search',
    name: 'Brave Search',
    line: 'Query Brave web, news, image and local search results',
    command: {
      command: 'npx',
      args: ['-y', '@brave/brave-search-mcp-server'],
      envKeys: ['BRAVE_API_KEY']
    },
    signIn: 'none',
    category: 'search',
    verified: 'official',
    docsUrl: 'https://github.com/brave/brave-search-mcp-server',
    keywords: ['web search', 'news', 'privacy']
  },
  {
    id: 'perplexity',
    name: 'Perplexity',
    line: 'Ask grounded web search and deep research questions',
    command: {
      command: 'npx',
      args: ['-y', '@perplexity-ai/mcp-server'],
      envKeys: ['PERPLEXITY_API_KEY']
    },
    signIn: 'none',
    category: 'search',
    verified: 'official',
    docsUrl: 'https://docs.perplexity.ai/guides/mcp-server',
    keywords: ['research', 'sonar', 'ai search', 'reasoning']
  },
  {
    id: 'miro',
    name: 'Miro',
    line: 'Read and create boards, diagrams and sticky notes',
    url: 'https://mcp.miro.com/',
    signIn: 'browser',
    category: 'docs',
    verified: 'official',
    docsUrl: 'https://github.com/miroapp/miro-ai',
    keywords: ['whiteboard', 'diagrams', 'collaboration', 'planning']
  },
  {
    id: 'resend',
    name: 'Resend',
    line: 'Send transactional emails and inspect delivery status',
    url: 'https://mcp.resend.com/mcp',
    signIn: 'browser',
    category: 'more',
    verified: 'official',
    docsUrl: 'https://resend.com/docs/mcp-server',
    keywords: ['email', 'mail', 'transactional', 'smtp']
  },
  {
    id: 'paypal',
    name: 'PayPal',
    line: 'Inspect invoices, orders, disputes and payment reports',
    url: 'https://mcp.paypal.com/mcp',
    signIn: 'browser',
    category: 'more',
    verified: 'official',
    docsUrl: 'https://github.com/paypal/paypal-mcp-server',
    keywords: ['payments', 'billing', 'invoices', 'commerce']
  },
  {
    id: 'huggingface',
    name: 'Hugging Face',
    line: 'Search models, datasets, papers and Spaces',
    url: 'https://huggingface.co/mcp',
    signIn: 'browser',
    category: 'more',
    verified: 'official',
    docsUrl: 'https://huggingface.co/settings/mcp',
    keywords: ['ml', 'models', 'datasets', 'spaces', 'ai']
  }
]
