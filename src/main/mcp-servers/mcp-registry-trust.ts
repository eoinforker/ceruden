// Trust-tier derivation and display-title fallback for Official MCP Registry entries.
import type {
  McpRegistryRemote,
  McpServerTrustTier
} from '../../shared/mcp-servers/mcp-registry-types'

const DNS_LABEL_PATTERN = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/

// Multi-tenant hosting, code-hosting, aggregator, and tunnel suffixes (matched as suffix or exact).
const SHARED_HOSTING_SUFFIXES: readonly string[] = [
  'github.io',
  'gitlab.io',
  'github.com',
  'gitlab.com',
  'pages.dev',
  'workers.dev',
  'vercel.app',
  'netlify.app',
  'herokuapp.com',
  'amazonaws.com',
  'azurewebsites.net',
  'appspot.com',
  'run.app',
  'cloudfunctions.net',
  'web.app',
  'firebaseapp.com',
  'fly.dev',
  'onrender.com',
  'railway.app',
  'replit.app',
  'replit.dev',
  'repl.co',
  'glitch.me',
  'deno.dev',
  'val.run',
  'modal.run',
  'hf.space',
  'pythonanywhere.com',
  'cloudapp.azure.com',
  'smithery.ai',
  'mcp.ai',
  'ngrok.io',
  'ngrok.app',
  'ngrok-free.app',
  'trycloudflare.com',
  'ts.net'
]

// Multi-label public suffix roots: exact roots (`uk.co/x`) cannot claim official, while registered
// domains beneath them (`uk.co.acme/x` -> `acme.co.uk`) can.
const MULTI_LABEL_PUBLIC_SUFFIXES = new Set([
  'co.uk',
  'org.uk',
  'ac.uk',
  'gov.uk',
  'me.uk',
  'net.uk',
  'com.au',
  'net.au',
  'org.au',
  'edu.au',
  'gov.au',
  'co.jp',
  'ne.jp',
  'or.jp',
  'co.nz',
  'co.in',
  'co.kr',
  'co.za',
  'com.br',
  'com.cn',
  'com.hk',
  'com.mx',
  'com.sg',
  'com.tw'
])

const GENERIC_SLUGS = new Set(['mcp', 'server', 'mcp-server', 'mcp_server', 'api', 'default'])
const SECOND_LEVEL_TLDS = new Set(['co', 'com', 'org', 'net', 'gov', 'edu', 'ac', 'me', 'ne', 'or'])
const IGNORED_VENDOR_LABELS = new Set(['mcp', 'api', 'www', 'app', 'io', 'dev'])

const TITLE_WORD_OVERRIDES: Readonly<Record<string, string>> = {
  mcp: 'MCP',
  ai: 'AI',
  api: 'API',
  sql: 'SQL',
  db: 'DB',
  cli: 'CLI',
  ui: 'UI',
  sdk: 'SDK',
  aws: 'AWS',
  gcp: 'GCP',
  ci: 'CI',
  cd: 'CD',
  url: 'URL',
  http: 'HTTP',
  ssh: 'SSH',
  dns: 'DNS',
  k8s: 'K8s',
  github: 'GitHub',
  gitlab: 'GitLab'
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null
}

function hostMatchesDomain(hostname: string, domain: string): boolean {
  const host = hostname.toLowerCase().replace(/\.+$/, '')
  return host === domain || host.endsWith(`.${domain}`)
}

function matchesNamespace(
  name: string,
  remotes: readonly McpRegistryRemote[],
  repositoryUrl: string | undefined
): boolean {
  const slash = name.indexOf('/')
  if (slash <= 0 || slash === name.length - 1 || name.includes('/', slash + 1)) {
    return false
  }
  const labels = name.slice(0, slash).toLowerCase().split('.')
  if (labels.length < 2 || labels.some((label) => !DNS_LABEL_PATTERN.test(label))) {
    return false
  }
  const domain = labels.toReversed().join('.')
  if (
    MULTI_LABEL_PUBLIC_SUFFIXES.has(domain) ||
    SHARED_HOSTING_SUFFIXES.some((suffix) => hostMatchesDomain(domain, suffix))
  ) {
    return false
  }
  // When remotes exist, every advertised remote must sit under the namespace domain so a repo URL
  // or a second matching remote cannot mask an unrelated endpoint installed at remotes[0].
  if (remotes.length > 0) {
    return remotes.every((remote) => hostMatchesDomain(new URL(remote.url).hostname, domain))
  }
  if (repositoryUrl) {
    try {
      return hostMatchesDomain(new URL(repositoryUrl).hostname, domain)
    } catch {
      return false
    }
  }
  return false
}

export function deriveRegistryTrustTier(
  name: string,
  meta: unknown,
  remotes: readonly McpRegistryRemote[],
  repositoryUrl: string | undefined
): McpServerTrustTier {
  const official = asRecord(asRecord(meta)?.['io.modelcontextprotocol.registry/official'])
  if (official?.status !== 'active') {
    return 'community'
  }
  return matchesNamespace(name, remotes, repositoryUrl) ? 'official' : 'community'
}

function formatTitleWord(part: string): string {
  const lower = part.toLowerCase()
  const override = Object.hasOwn(TITLE_WORD_OVERRIDES, lower)
    ? TITLE_WORD_OVERRIDES[lower]
    : undefined
  return override ?? `${part[0]?.toUpperCase() ?? ''}${part.slice(1)}`
}

function vendorFromNamespace(namespace: string): string | undefined {
  const labels = namespace.split('.').filter(Boolean)
  if (labels.length < 2) {
    return undefined
  }
  const start = labels.length >= 3 && SECOND_LEVEL_TLDS.has(labels[1].toLowerCase()) ? 2 : 1
  for (let i = labels.length - 1; i >= start; i -= 1) {
    const candidate = labels[i]
    if (!IGNORED_VENDOR_LABELS.has(candidate.toLowerCase())) {
      return candidate
    }
  }
  return labels[start]
}

export function fallbackRegistryTitle(name: string): string {
  const slash = name.indexOf('/')
  const slug = slash !== -1 ? name.slice(slash + 1) : name
  const parts = slug.split(/[-_]+/).filter(Boolean)
  if (slash > 0 && GENERIC_SLUGS.has(slug.toLowerCase())) {
    const vendor = vendorFromNamespace(name.slice(0, slash))
    if (vendor && !parts.some((part) => part.toLowerCase() === vendor.toLowerCase())) {
      parts.unshift(...vendor.split(/[-_]+/).filter(Boolean))
    }
  }
  return parts.map(formatTitleWord).join(' ')
}
