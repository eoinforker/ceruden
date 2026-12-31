// Live "Discover in MCP Registry" section showing trust badges, transport pills, docs links, and pagination.
import React from 'react'
import { ExternalLink, Globe, SquareTerminal } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'
import {
  BotAppCaption,
  BotAppGrid,
  BotAppLogo,
  BotAppRowButton
} from '@/components/bots/apps/BotAppRow'
import { ManageButton } from '@/components/bots/apps/BotAppsRows'
import { BotAppLogoBadge } from '@/components/bots/apps/BotAppStepParts'
import type { McpRegistryServer } from '../../../../../shared/mcp-servers/mcp-registry-types'
import {
  isSafeHttpsUrl,
  mcpCommandPackageMatches,
  normalizeMcpServerUrl,
  registryServerSlug,
  safeUrlHostname
} from '../../../../../shared/mcp-servers/mcp-server-catalog'
import type { McpServerView } from '@/runtime/mcp-servers/mcp-servers-client'
import type { McpRegistryState } from './use-mcp-registry-search'

/** Finds an already-installed host server matching a registry server's URL or command package. */
export function installedRegistryServer(
  entry: McpRegistryServer,
  servers: readonly McpServerView[]
): McpServerView | undefined {
  const remoteUrls = new Set(entry.remotes.map((remote) => normalizeMcpServerUrl(remote.url)))
  const slug = registryServerSlug(entry.name)
  return servers.find((server) => {
    if (server.transport === 'http') {
      return remoteUrls.has(normalizeMcpServerUrl(server.detail))
    }
    if (server.transport !== 'command' || entry.remotes.length > 0) {
      return false
    }
    if (
      entry.packages.some((pkg) =>
        mcpCommandPackageMatches(server.detail, pkg.command, pkg.identifier)
      )
    ) {
      return true
    }
    return entry.packages.length === 0 && slug.length > 0 && server.name === slug
  })
}

function RegistryServerRow({
  entry,
  installed,
  onSelect,
  onManage
}: {
  entry: McpRegistryServer
  installed: McpServerView | undefined
  onSelect: (entry: McpRegistryServer) => void
  onManage: (server: McpServerView) => void
}): React.JSX.Element {
  const t = useTranslate()
  const isRemote = entry.remotes.length > 0
  const candidateDocsUrl = entry.websiteUrl ?? entry.repositoryUrl
  const docsUrl = isSafeHttpsUrl(candidateDocsUrl) ? candidateDocsUrl : undefined
  const remoteHost = isRemote ? safeUrlHostname(entry.remotes[0]?.url) : null
  const identity = remoteHost ? `${entry.name} · ${remoteHost}` : entry.name
  return (
    <li className="@container/app-row flex min-h-16 min-w-0 items-center gap-3 rounded-lg px-2 py-1.5 transition-colors hover:bg-accent/40">
      <span className="relative shrink-0">
        <BotAppLogo
          plain
          size="catalog"
          icon={isRemote ? <Globe className="size-5" /> : <SquareTerminal className="size-5" />}
        />
        {installed ? <BotAppLogoBadge kind="added" size="sm" /> : null}
      </span>
      <span className="min-w-24 flex-1 space-y-0.5">
        <span className="flex min-w-0 flex-wrap items-center gap-1.5 text-sm leading-[18px] font-medium">
          <span className="truncate" title={entry.title}>
            {entry.title}
          </span>
          {entry.verified === 'official' ? (
            <Badge variant="success">{t('perient.mcp.badge.official', 'Official')}</Badge>
          ) : (
            <Badge variant="warning">{t('perient.mcp.badge.community', 'Community')}</Badge>
          )}
          <Badge variant="compactMuted">
            {isRemote
              ? t('perient.mcp.transport.remote', 'Remote')
              : t('perient.mcp.transport.localCli', 'Local CLI')}
          </Badge>
        </span>
        <span
          className="block truncate font-mono text-2xs leading-3.5 text-muted-foreground"
          title={identity}
        >
          {identity}
        </span>
        {entry.description ? (
          <span
            className="block truncate text-xs leading-4 text-muted-foreground"
            title={entry.description}
          >
            {entry.description}
          </span>
        ) : null}
      </span>
      <div className="flex shrink-0 items-center gap-1">
        {docsUrl ? (
          <Button
            type="button"
            variant="ghost-muted"
            size="icon-sm"
            aria-label={t('perient.mcp.registry.openDocs', 'Open docs for {{name}}', {
              name: entry.title
            })}
            onClick={() =>
              void Promise.resolve(window.api?.shell?.openUrl(docsUrl)).catch(() => {})
            }
          >
            <ExternalLink className="size-3.5" />
          </Button>
        ) : null}
        {installed ? (
          <ManageButton name={entry.title} onClick={() => onManage(installed)} />
        ) : (
          <BotAppRowButton onClick={() => onSelect(entry)}>
            {t('bots.apps.add', 'Add')}
          </BotAppRowButton>
        )}
      </div>
    </li>
  )
}

export function McpRegistrySection({
  state,
  servers,
  onSelect,
  onManage,
  standalone = false
}: {
  state: McpRegistryState
  servers: readonly McpServerView[]
  onSelect: (entry: McpRegistryServer) => void
  onManage: (server: McpServerView) => void
  /** True when rendered as the dedicated Registry tab rather than appended under curated results. */
  standalone?: boolean
}): React.JSX.Element | null {
  const t = useTranslate()
  const title = standalone
    ? t('perient.mcp.registry.title', 'Official MCP Registry')
    : t('perient.mcp.registry.discoverTitle', 'Discover in MCP Registry')
  if (state.unsupported) {
    if (!standalone) {
      return null
    }
    return (
      <section aria-label={title} className="px-2 py-8 text-center text-sm text-muted-foreground">
        {t(
          'perient.mcp.registry.unsupported',
          'Update this host to search the Official MCP Registry.'
        )}
      </section>
    )
  }
  if (!standalone && !state.loading && !state.error && state.servers.length === 0) {
    return null
  }
  return (
    <section aria-label={title}>
      <BotAppCaption
        title={title}
        count={!state.loading && state.servers.length > 0 ? state.servers.length : undefined}
      />
      {state.loading && state.servers.length === 0 ? (
        <p className="px-2 py-4 text-xs text-muted-foreground">
          {t('perient.mcp.registry.loading', 'Searching the Official MCP Registry…')}
        </p>
      ) : state.error ? (
        <p className="px-2 py-4 text-xs text-destructive" role="alert">
          {t('perient.mcp.registry.error', 'Could not reach the MCP Registry: {{message}}', {
            message: state.error
          })}
        </p>
      ) : state.servers.length === 0 ? (
        standalone ? (
          <p className="px-2 py-6 text-center text-sm text-muted-foreground">
            {t('perient.mcp.registry.empty', 'No matching servers found in the MCP Registry.')}
          </p>
        ) : null
      ) : (
        <>
          <BotAppGrid>
            {state.servers.map((entry) => (
              <RegistryServerRow
                key={entry.name}
                entry={entry}
                installed={installedRegistryServer(entry, servers)}
                onSelect={onSelect}
                onManage={onManage}
              />
            ))}
          </BotAppGrid>
          {state.loadMoreError ? (
            <p className="px-2 pt-2 text-center text-xs text-destructive" role="alert">
              {t('perient.mcp.registry.loadMoreError', 'Could not load more servers: {{message}}', {
                message: state.loadMoreError
              })}
            </p>
          ) : null}
          {state.onLoadMore ? (
            <div className="flex justify-center pt-3">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={state.loadingMore || state.loading}
                onClick={state.onLoadMore}
              >
                {state.loadingMore
                  ? t('perient.mcp.registry.loadingMore', 'Loading more…')
                  : state.loadMoreError
                    ? t('perient.mcp.registry.retryLoadMore', 'Retry')
                    : t('perient.mcp.registry.loadMore', 'Load more')}
              </Button>
            </div>
          ) : null}
        </>
      )}
    </section>
  )
}
