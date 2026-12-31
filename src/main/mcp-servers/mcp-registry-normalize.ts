// Normalization and strict package allowlisting for Official MCP Registry responses.
import { BOT_TOOL_ENV_NAME_PATTERN, BOT_TOOL_HEADER_NAME_PATTERN } from '../../shared/bot-tools'
import type {
  McpRegistryPackage,
  McpRegistryRemote,
  McpRegistryRemoteHeader,
  McpRegistryServer
} from '../../shared/mcp-servers/mcp-registry-types'
import { normalizeMcpServerUrl } from '../../shared/mcp-servers/mcp-server-catalog'
import { validateRegistryRemoteUrl } from './mcp-registry-install-guard'
import { deriveRegistryTrustTier, fallbackRegistryTitle } from './mcp-registry-trust'

export { deriveRegistryTrustTier }

const MAX_REQUIRED_ENV_KEYS = 12
// BotToolInputSchema caps args at 64; npx prepends `['-y', '<pkg>@<ver>']`.
const MAX_POSITIONAL_ARGS = 62
const MAX_NPM_IDENTIFIER_LENGTH = 214
const NPM_PACKAGE_PATTERN = /^(?:@[a-z0-9][a-z0-9._-]{0,127}\/)?[a-z0-9][a-z0-9._-]{0,127}$/
const PYPI_PACKAGE_PATTERN = /^[A-Za-z0-9](?:[A-Za-z0-9._-]{0,126}[A-Za-z0-9])?$/
const PACKAGE_VERSION_PATTERN = /^[A-Za-z0-9][A-Za-z0-9.+_-]{0,63}$/
const SAFE_POSITIONAL_ARG_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:/=-]{0,127}$/

const EXPECTED_REGISTRY_BASE_URLS: Record<'npm' | 'pypi', ReadonlySet<string>> = {
  npm: new Set(['https://registry.npmjs.org']),
  pypi: new Set(['https://pypi.org', 'https://pypi.org/simple'])
}

const DISALLOWED_ENV_KEYS = new Set([
  'NODE_OPTIONS',
  'LD_PRELOAD',
  'LD_LIBRARY_PATH',
  'DYLD_INSERT_LIBRARIES',
  'DYLD_LIBRARY_PATH',
  'PATH',
  'NPM_CONFIG_REGISTRY',
  'UV_INDEX_URL',
  'PYTHONPATH',
  'PYTHONSTARTUP'
])

export function asRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null
}

export function asNonEmptyString(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim().length > 0 ? value.trim() : undefined
}

function safeHttpsLink(raw: unknown): string | undefined {
  const text = asNonEmptyString(raw)
  if (!text) {
    return undefined
  }
  const normalized = text.replace(/^git\+/, '').replace(/\.git$/, '')
  return validateRegistryRemoteUrl(normalized) ?? undefined
}

function normalizeRemoteHeaders(raw: unknown): McpRegistryRemoteHeader[] | undefined {
  if (!Array.isArray(raw)) {
    return undefined
  }
  const headers: McpRegistryRemoteHeader[] = []
  const seen = new Set<string>()
  for (const item of raw) {
    const rec = asRecord(item)
    const name = asNonEmptyString(rec?.name)
    if (!name || !BOT_TOOL_HEADER_NAME_PATTERN.test(name)) {
      continue
    }
    const lower = name.toLowerCase()
    if (seen.has(lower)) {
      continue
    }
    seen.add(lower)
    headers.push({ name, required: rec?.isRequired === true, secret: rec?.isSecret === true })
  }
  return headers.length > 0 ? headers : undefined
}

function normalizeRemotes(raw: unknown): McpRegistryRemote[] {
  if (!Array.isArray(raw)) {
    return []
  }
  const remotes: McpRegistryRemote[] = []
  const seen = new Set<string>()
  for (const item of raw) {
    const rec = asRecord(item)
    if (!rec || rec.type !== 'streamable-http') {
      continue
    }
    const rawUrl = asNonEmptyString(rec.url)
    const validated = rawUrl ? validateRegistryRemoteUrl(rawUrl) : null
    if (!validated || seen.has(validated)) {
      continue
    }
    seen.add(validated)
    const headers = normalizeRemoteHeaders(rec.headers)
    remotes.push({ type: 'streamable-http', url: validated, ...(headers ? { headers } : {}) })
  }
  return remotes
}

function normalizePositionalArgs(raw: unknown): string[] {
  if (!Array.isArray(raw)) {
    return []
  }
  const args: string[] = []
  for (const item of raw) {
    if (args.length >= MAX_POSITIONAL_ARGS) {
      break
    }
    const rec = asRecord(item)
    if (rec?.type !== 'positional') {
      continue
    }
    const value = asNonEmptyString(rec.value)
    // Strip flag-like arguments, traversal segments, and unexpected characters.
    if (
      !value ||
      value.startsWith('-') ||
      value.includes('..') ||
      !SAFE_POSITIONAL_ARG_PATTERN.test(value)
    ) {
      continue
    }
    args.push(value)
  }
  return args
}

function normalizeRequiredEnvKeys(raw: unknown): string[] {
  if (!Array.isArray(raw)) {
    return []
  }
  const keys: string[] = []
  const seen = new Set<string>()
  for (const item of raw) {
    const rec = asRecord(item)
    if (rec?.isRequired !== true) {
      continue
    }
    const name = asNonEmptyString(rec.name)
    if (
      !name ||
      !BOT_TOOL_ENV_NAME_PATTERN.test(name) ||
      DISALLOWED_ENV_KEYS.has(name.toUpperCase()) ||
      seen.has(name)
    ) {
      continue
    }
    seen.add(name)
    keys.push(name)
    if (keys.length >= MAX_REQUIRED_ENV_KEYS) {
      break
    }
  }
  return keys
}

function isAllowedRegistryBaseUrl(registryType: 'npm' | 'pypi', raw: unknown): boolean {
  if (raw === undefined) {
    return true
  }
  const text = asNonEmptyString(raw)
  if (!text) {
    return false
  }
  return EXPECTED_REGISTRY_BASE_URLS[registryType].has(normalizeMcpServerUrl(text))
}

export function normalizeRegistryPackage(raw: unknown): McpRegistryPackage | null {
  const rec = asRecord(raw)
  if (!rec) {
    return null
  }
  const registryType = rec.registryType
  if (registryType !== 'npm' && registryType !== 'pypi') {
    return null
  }
  if (!isAllowedRegistryBaseUrl(registryType, rec.registryBaseUrl)) {
    return null
  }
  if (rec.transport !== undefined) {
    const transport = asRecord(rec.transport)
    if (!transport || (transport.type !== undefined && transport.type !== 'stdio')) {
      return null
    }
  }
  const identifier = asNonEmptyString(rec.identifier)
  const version = asNonEmptyString(rec.version)
  if (!identifier || !version || identifier.startsWith('-') || version.startsWith('-')) {
    return null
  }
  if (
    version.toLowerCase() === 'latest' ||
    identifier.includes('..') ||
    version.includes('..') ||
    (registryType === 'npm' && identifier.length > MAX_NPM_IDENTIFIER_LENGTH)
  ) {
    return null
  }
  const idPattern = registryType === 'npm' ? NPM_PACKAGE_PATTERN : PYPI_PACKAGE_PATTERN
  if (!idPattern.test(identifier) || !PACKAGE_VERSION_PATTERN.test(version)) {
    return null
  }
  const extraArgs = normalizePositionalArgs(rec.packageArguments)
  const envKeys = normalizeRequiredEnvKeys(rec.environmentVariables)
  return registryType === 'npm'
    ? {
        registryType,
        identifier,
        version,
        command: 'npx',
        args: ['-y', `${identifier}@${version}`, ...extraArgs],
        envKeys
      }
    : {
        registryType,
        identifier,
        version,
        command: 'uvx',
        args: [`${identifier}==${version}`, ...extraArgs],
        envKeys
      }
}

export function normalizeRegistryServerEntry(entry: unknown): McpRegistryServer | null {
  const rec = asRecord(entry)
  const officialMeta = asRecord(asRecord(rec?._meta)?.['io.modelcontextprotocol.registry/official'])
  if (officialMeta?.status === 'deprecated') {
    return null
  }
  const server = asRecord(rec?.server) ?? rec
  if (!server) {
    return null
  }
  const name = asNonEmptyString(server.name)
  const version = asNonEmptyString(server.version)
  if (!name || !version) {
    return null
  }
  const remotes = normalizeRemotes(server.remotes)
  const rawPackages = Array.isArray(server.packages) ? server.packages : []
  const packages: McpRegistryPackage[] = []
  for (const item of rawPackages) {
    const normalized = normalizeRegistryPackage(item)
    if (normalized) {
      packages.push(normalized)
    }
  }
  if (remotes.length === 0 && packages.length === 0) {
    return null
  }
  const repositoryUrl = safeHttpsLink(asRecord(server.repository)?.url)
  const websiteUrl = safeHttpsLink(server.websiteUrl)
  return {
    name,
    title: asNonEmptyString(server.title) ?? (fallbackRegistryTitle(name) || name),
    description: asNonEmptyString(server.description) ?? '',
    version,
    verified: deriveRegistryTrustTier(name, rec?._meta, remotes, repositoryUrl),
    ...(websiteUrl ? { websiteUrl } : {}),
    ...(repositoryUrl ? { repositoryUrl } : {}),
    remotes,
    packages
  }
}
