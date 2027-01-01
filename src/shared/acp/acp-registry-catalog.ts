import {
  ACP_REGISTRY_CDN_BASE,
  acpRegistryDocumentEnvelopeSchema,
  acpRegistryEntrySchema,
  isSafeHttpsUrl,
  isSafeHttpUrl,
  type AcpRegistryBinaryTargetSpec,
  type AcpRegistryCatalogItem,
  type AcpRegistryDistributionKind,
  type AcpRegistryDocument,
  type AcpRegistryEntry,
  type AcpRegistryLaunchSpec,
  type AcpRegistrySearchFilter
} from './acp-registry-types'

export { mapRegistryIdToCerudenAgent } from './acp-registry-types'

function normalizeOptionalUrl(value: string | null | undefined): string | undefined {
  if (!value) {
    return undefined
  }
  const trimmed = value.trim()
  return trimmed && isSafeHttpUrl(trimmed) ? trimmed : undefined
}

function normalizeIconUrl(value: string | null | undefined): string | undefined {
  if (!value) {
    return undefined
  }
  const trimmed = value.trim()
  if (!trimmed) {
    return undefined
  }
  if (isSafeHttpsUrl(trimmed)) {
    return trimmed
  }
  if (/^[a-z0-9][a-z0-9._/-]*\.svg$/i.test(trimmed) && !trimmed.includes('..')) {
    return `${ACP_REGISTRY_CDN_BASE}${trimmed.replace(/^\/+/, '')}`
  }
  return undefined
}

/** Validates a relative executable member inside an extracted archive without path traversal. */
export function normalizeAcpBinaryMemberPath(cmd: string): string | null {
  const trimmed = cmd.trim()
  if (!trimmed || /[\0\r\n]/.test(trimmed) || trimmed.startsWith('/') || trimmed.startsWith('\\')) {
    return null
  }
  const segments = trimmed.replace(/^\.[\\/]/, '').split(/[\\/]/)
  const valid =
    segments.length > 0 &&
    segments.every(
      (segment) =>
        segment.length > 0 && segment !== '.' && segment !== '..' && !segment.includes(':')
    )
  return valid ? segments.join('/') : null
}

/** Parses an ACP registry JSON document, skipping malformed agents without hiding valid entries. */
export function parseAcpRegistryDocument(raw: unknown): AcpRegistryDocument {
  const envelope = acpRegistryDocumentEnvelopeSchema.parse(raw)
  const seen = new Set<string>()
  const agents: AcpRegistryEntry[] = []

  for (const candidate of envelope.agents) {
    const parsed = acpRegistryEntrySchema.safeParse(candidate)
    if (!parsed.success || seen.has(parsed.data.id)) {
      continue
    }
    const data = parsed.data
    seen.add(data.id)
    const repository = normalizeOptionalUrl(data.repository)
    const website = normalizeOptionalUrl(data.website)
    const icon = normalizeIconUrl(data.icon)
    agents.push({
      id: data.id,
      name: data.name,
      version: data.version,
      description: data.description,
      ...(repository ? { repository } : {}),
      ...(website ? { website } : {}),
      ...(data.authors && data.authors.length > 0 ? { authors: data.authors } : {}),
      ...(data.license ? { license: data.license } : {}),
      ...(icon ? { icon } : {}),
      distribution: data.distribution
    })
  }

  return { version: envelope.version ?? '1.0.0', agents }
}

function quoteDisplayToken(token: string): string {
  if (/^[A-Za-z0-9_@./:=+-]+$/.test(token)) {
    return token
  }
  return `"${token.replace(/(["\\])/g, '\\$1')}"`
}

export function formatAcpLaunchCommand(command: string, args: readonly string[]): string {
  return [command, ...args].map(quoteDisplayToken).join(' ')
}

export function listAcpRegistryDistributions(
  entry: Pick<AcpRegistryEntry, 'distribution'>
): AcpRegistryDistributionKind[] {
  const kinds: AcpRegistryDistributionKind[] = []
  if (entry.distribution.npx) {
    kinds.push('npx')
  }
  if (entry.distribution.uvx) {
    kinds.push('uvx')
  }
  if (entry.distribution.binary && Object.keys(entry.distribution.binary).length > 0) {
    kinds.push('binary')
  }
  return kinds
}

function findBinaryTarget(
  binary: Record<string, AcpRegistryBinaryTargetSpec>,
  hostTarget: string | null
): AcpRegistryBinaryTargetSpec | null {
  if (!hostTarget) {
    return null
  }
  if (binary[hostTarget]) {
    return binary[hostTarget]
  }
  if (hostTarget.endsWith('-musl')) {
    const glibcKey = hostTarget.slice(0, -'-musl'.length)
    if (binary[glibcKey]) {
      return binary[glibcKey]
    }
  }
  return null
}

export function resolveAcpRegistryLaunchSpecForKind(
  entry: AcpRegistryEntry,
  kind: AcpRegistryDistributionKind,
  hostTarget: string | null
): AcpRegistryLaunchSpec | null {
  if (kind === 'npx') {
    const dist = entry.distribution.npx
    if (!dist) {
      return null
    }
    const args = ['-y', dist.package, ...(dist.args ?? [])]
    return {
      distributionKind: 'npx',
      command: 'npx',
      args,
      env: { ...dist.env },
      displayCommand: formatAcpLaunchCommand('npx', args),
      packageSpec: dist.package,
      supportedOnHost: true
    }
  }
  if (kind === 'uvx') {
    const dist = entry.distribution.uvx
    if (!dist) {
      return null
    }
    const args = [dist.package, ...(dist.args ?? [])]
    return {
      distributionKind: 'uvx',
      command: 'uvx',
      args,
      env: { ...dist.env },
      displayCommand: formatAcpLaunchCommand('uvx', args),
      packageSpec: dist.package,
      supportedOnHost: true
    }
  }
  const binary = entry.distribution.binary
  if (!binary || Object.keys(binary).length === 0) {
    return null
  }
  const target = findBinaryTarget(binary, hostTarget)
  if (!target) {
    return {
      distributionKind: 'binary',
      command: entry.id,
      args: [],
      env: {},
      displayCommand: entry.id,
      supportedOnHost: false,
      unsupportedReason: hostTarget
        ? `No binary build published for ${hostTarget}`
        : 'Unsupported host architecture for binary builds'
    }
  }
  const member = normalizeAcpBinaryMemberPath(target.cmd)
  if (!member) {
    return {
      distributionKind: 'binary',
      command: entry.id,
      args: [],
      env: {},
      displayCommand: entry.id,
      archiveUrl: target.archive,
      supportedOnHost: false,
      unsupportedReason: 'Archive executable path failed safety validation'
    }
  }
  const args = [...(target.args ?? [])]
  return {
    distributionKind: 'binary',
    command: member,
    args,
    env: { ...target.env },
    displayCommand: formatAcpLaunchCommand(member, args),
    archiveUrl: target.archive,
    ...(target.sha256 ? { archiveSha256: target.sha256 } : {}),
    binaryMember: member,
    supportedOnHost: true
  }
}

export function resolveAcpRegistryLaunches(
  entry: AcpRegistryEntry,
  hostTarget: string | null
): {
  distributions: AcpRegistryDistributionKind[]
  launchesByDistribution: Partial<Record<AcpRegistryDistributionKind, AcpRegistryLaunchSpec>>
  recommendedLaunch: AcpRegistryLaunchSpec | null
} {
  const distributions = listAcpRegistryDistributions(entry)
  const launchesByDistribution: Partial<
    Record<AcpRegistryDistributionKind, AcpRegistryLaunchSpec>
  > = {}
  for (const kind of distributions) {
    const spec = resolveAcpRegistryLaunchSpecForKind(entry, kind, hostTarget)
    if (spec) {
      launchesByDistribution[kind] = spec
    }
  }
  const preference: readonly AcpRegistryDistributionKind[] = ['npx', 'uvx', 'binary']
  const supported = preference
    .map((kind) => launchesByDistribution[kind])
    .find((spec): spec is AcpRegistryLaunchSpec => Boolean(spec?.supportedOnHost))
  const recommendedLaunch =
    supported ??
    preference
      .map((kind) => launchesByDistribution[kind])
      .find((spec): spec is AcpRegistryLaunchSpec => Boolean(spec)) ??
    null
  return { distributions, launchesByDistribution, recommendedLaunch }
}

export function filterAcpRegistryItems(
  items: readonly AcpRegistryCatalogItem[],
  filter: AcpRegistrySearchFilter
): AcpRegistryCatalogItem[] {
  const distribution = filter.distribution ?? 'all'
  const installedOnly = filter.installedOnly === true
  const tokens = (filter.query ?? '').trim().toLowerCase().split(/\s+/).filter(Boolean)

  return items.filter((item) => {
    if (installedOnly && !item.installed && !item.detectedInCeruden) {
      return false
    }
    if (distribution !== 'all' && !item.distributions.includes(distribution)) {
      return false
    }
    if (tokens.length === 0) {
      return true
    }
    const haystack = [
      item.entry.id,
      item.entry.name,
      item.entry.description,
      item.entry.license ?? '',
      item.cerudenAgentId ?? '',
      ...(item.entry.authors ?? []),
      item.entry.distribution.npx?.package ?? '',
      item.entry.distribution.uvx?.package ?? '',
      ...item.distributions
    ]
      .join(' ')
      .toLowerCase()
    return tokens.every((token) => haystack.includes(token))
  })
}
