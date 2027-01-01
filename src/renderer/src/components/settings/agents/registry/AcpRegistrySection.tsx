import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Loader2, RefreshCw, Search, WifiOff, X } from 'lucide-react'
import { toast } from 'sonner'
import { isPairedWebClientWindow } from '@/app-shell/chrome/desktop-window-chrome'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import { appStoreActions } from '@/store/actions'
import type {
  AcpRegistryCatalogSnapshot,
  AcpRegistryDistributionKind
} from '../../../../../../shared/acp/acp-registry-types'
import { filterAcpRegistryItems } from '../../../../../../shared/acp/acp-registry-catalog'
import { SettingsBadge, SettingsSegmentedControl } from '../../form-controls/SettingsFormControls'
import type { SettingsHostScope } from '../../host-scope/settings-host-scope'
import { SettingsGroup } from '../../section-layout/SettingsGroup'
import { ACP_REGISTRY_SECTION_ID } from './acp-registry-search'
import { AcpRegistryAgentRow } from './AcpRegistryAgentRow'

type DistributionFilter = AcpRegistryDistributionKind | 'all'
const DISTRIBUTION_FILTER_KINDS: readonly AcpRegistryDistributionKind[] = ['npx', 'uvx', 'binary']

export function AcpRegistrySection({
  hostScope
}: {
  hostScope: SettingsHostScope
}): React.JSX.Element | null {
  const t = useTranslate()
  const api = typeof window !== 'undefined' ? window.api?.acpRegistry : undefined
  const isLocal = hostScope.target.kind === 'local' && !isPairedWebClientWindow()

  const [snapshot, setSnapshot] = useState<AcpRegistryCatalogSnapshot | null>(null)
  const [loading, setLoading] = useState(false)
  const [refreshing, setRefreshing] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [distribution, setDistribution] = useState<DistributionFilter>('all')
  const [installedOnly, setInstalledOnly] = useState(false)
  const [expandedIds, setExpandedIds] = useState<Readonly<Record<string, boolean>>>({})
  const [installingId, setInstallingId] = useState<string | null>(null)
  const [removingId, setRemovingId] = useState<string | null>(null)
  const mountedRef = useRef(true)

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
    }
  }, [])

  const loadCatalog = useCallback(
    async (forceRefresh: boolean): Promise<void> => {
      if (!api || !isLocal) {
        return
      }
      if (forceRefresh) {
        setRefreshing(true)
      } else {
        setLoading(true)
      }
      setLoadError(null)
      try {
        const next = forceRefresh ? await api.refresh() : await api.list()
        if (mountedRef.current) {
          setSnapshot(next)
        }
      } catch (error) {
        if (mountedRef.current) {
          setLoadError(
            error instanceof Error && error.message.trim()
              ? error.message
              : t('settings.agents.acpRegistry.loadFailed', 'Could not load the ACP Registry.')
          )
        }
      } finally {
        if (mountedRef.current) {
          setLoading(false)
          setRefreshing(false)
        }
      }
    },
    [api, isLocal, t]
  )

  useEffect(() => {
    void loadCatalog(false)
  }, [loadCatalog])

  const filteredItems = useMemo(
    () =>
      snapshot
        ? filterAcpRegistryItems(snapshot.items, { query, distribution, installedOnly })
        : [],
    [snapshot, query, distribution, installedOnly]
  )

  const installedCount = useMemo(
    () =>
      snapshot
        ? snapshot.items.filter((item) => item.installed || item.detectedInCeruden).length
        : 0,
    [snapshot]
  )

  const refreshHostState = useCallback(
    () =>
      Promise.allSettled([
        appStoreActions.fetchSettings({ deferOwnerWorktreeVisibilityDefaults: true }),
        appStoreActions.refreshDetectedAgents(undefined, { userInitiated: true }),
        loadCatalog(false)
      ]),
    [loadCatalog]
  )

  const handleInstall = useCallback(
    async (id: string, distributionKind?: AcpRegistryDistributionKind): Promise<void> => {
      if (!api) {
        return
      }
      setInstallingId(id)
      try {
        const result = await api.install({ id, distributionKind, preparePackage: true })
        if (!result.ok) {
          toast.error(
            result.error ??
              t(
                'settings.agents.acpRegistry.installFailed',
                'Could not add agent from ACP Registry.'
              )
          )
          return
        }
        toast.success(
          t('settings.agents.acpRegistry.installSuccess', 'Added {{agent}} to Ceruden.', {
            agent: result.record?.name ?? id
          })
        )
        if (result.warnings?.[0]) {
          toast.info(result.warnings[0])
        }
        await refreshHostState()
      } catch (error) {
        toast.error(
          error instanceof Error && error.message.trim()
            ? error.message
            : t(
                'settings.agents.acpRegistry.installFailed',
                'Could not add agent from ACP Registry.'
              )
        )
      } finally {
        if (mountedRef.current) {
          setInstallingId(null)
        }
      }
    },
    [api, refreshHostState, t]
  )

  const handleRemove = useCallback(
    async (id: string): Promise<void> => {
      if (!api) {
        return
      }
      setRemovingId(id)
      try {
        const result = await api.remove(id)
        if (!result.ok) {
          toast.error(
            result.error ??
              t('settings.agents.acpRegistry.removeFailed', 'Could not remove agent from Ceruden.')
          )
          return
        }
        toast.success(t('settings.agents.acpRegistry.removeSuccess', 'Removed agent from Ceruden.'))
        await refreshHostState()
      } catch {
        toast.error(
          t('settings.agents.acpRegistry.removeFailed', 'Could not remove agent from Ceruden.')
        )
      } finally {
        if (mountedRef.current) {
          setRemovingId(null)
        }
      }
    },
    [api, refreshHostState, t]
  )

  if (!api || !isLocal) {
    return null
  }

  const totalCount = snapshot?.items.length ?? 0
  const hasFilters = Boolean(query.trim()) || distribution !== 'all' || installedOnly

  return (
    <SettingsGroup
      id={ACP_REGISTRY_SECTION_ID}
      title={
        <span className="flex flex-wrap items-center gap-2">
          {t('settings.agents.acpRegistry.title', 'ACP Registry')}
          {totalCount > 0 ? (
            <SettingsBadge tone="muted">
              {totalCount} {t('settings.agents.acpRegistry.agentsCount', 'agents')}
            </SettingsBadge>
          ) : null}
          {snapshot?.offline ? (
            <SettingsBadge tone="muted">
              <WifiOff aria-hidden className="size-2.5" />
              {snapshot.source === 'cache'
                ? t('settings.agents.acpRegistry.cachedBadge', 'Cached')
                : t('settings.agents.acpRegistry.offlineBadge', 'Offline catalog')}
            </SettingsBadge>
          ) : null}
        </span>
      }
      description={t(
        'settings.agents.acpRegistry.description',
        'Search and add open Agent Client Protocol agents directly into Ceruden.'
      )}
      action={
        <Button
          type="button"
          variant="ghost-muted"
          size="xs"
          onClick={() => void loadCatalog(true)}
          disabled={refreshing || loading}
        >
          <RefreshCw
            aria-hidden
            className={cn(
              'size-3',
              (refreshing || loading) && 'animate-spin motion-reduce:animate-none'
            )}
          />
          {refreshing
            ? t('settings.agents.acpRegistry.refreshing', 'Refreshing...')
            : t('settings.agents.acpRegistry.refresh', 'Refresh')}
        </Button>
      }
    >
      <div data-settings-row="" className="space-y-2.5 py-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-44 flex-1">
            <Search
              aria-hidden
              className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground"
            />
            <Input
              type="search"
              density="compact"
              inset="leadingIcon"
              adornment="trailing"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={t(
                'settings.agents.acpRegistry.searchPlaceholder',
                'Search ACP agents by name, ID, or package...'
              )}
              aria-label={t('settings.agents.acpRegistry.searchAriaLabel', 'Search ACP Registry')}
            />
            {query ? (
              <button
                type="button"
                aria-label={t('settings.agents.acpRegistry.clearSearch', 'Clear search')}
                onClick={() => setQuery('')}
                className="absolute top-1/2 right-2 -translate-y-1/2 rounded-sm p-0.5 text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
              >
                <X aria-hidden className="size-3" />
              </button>
            ) : null}
          </div>
          <SettingsSegmentedControl<DistributionFilter>
            size="sm"
            ariaLabel={t(
              'settings.agents.acpRegistry.filterDistribution',
              'Filter by distribution type'
            )}
            value={distribution}
            onChange={setDistribution}
            options={[
              { value: 'all', label: t('settings.agents.acpRegistry.filterAll', 'All') },
              ...DISTRIBUTION_FILTER_KINDS.map((kind) => ({ value: kind, label: kind }))
            ]}
          />
          {installedCount > 0 ? (
            <Button
              type="button"
              variant={installedOnly ? 'secondary' : 'ghost'}
              size="xs"
              onClick={() => setInstalledOnly((prev) => !prev)}
            >
              {t('settings.agents.acpRegistry.installedFilter', 'Installed')}
              <span className="font-mono text-2xs text-muted-foreground">{installedCount}</span>
            </Button>
          ) : null}
        </div>
        {snapshot?.offline ? (
          <div
            role="status"
            className="flex items-center justify-between gap-3 rounded-md border border-border/70 bg-muted/35 px-3 py-2 text-xs text-muted-foreground"
          >
            <span className="min-w-0">
              {snapshot.source === 'cache'
                ? t(
                    'settings.agents.acpRegistry.offlineCacheNotice',
                    'Registry unreachable. Showing the last cached catalog.'
                  )
                : t(
                    'settings.agents.acpRegistry.offlineFallbackNotice',
                    'Registry unreachable. Showing the built-in offline catalog.'
                  )}
            </span>
            <Button
              type="button"
              variant="ghost"
              size="xs"
              disabled={refreshing}
              onClick={() => void loadCatalog(true)}
              className="shrink-0"
            >
              {t('settings.agents.acpRegistry.retry', 'Retry')}
            </Button>
          </div>
        ) : null}
        {loadError && !snapshot ? (
          <div
            role="alert"
            className="flex items-center justify-between gap-3 rounded-md border border-destructive/40 bg-destructive/5 px-3 py-2 text-xs text-destructive"
          >
            <span>{loadError}</span>
            <Button
              type="button"
              variant="ghost-destructive"
              size="xs"
              onClick={() => void loadCatalog(true)}
              className="shrink-0"
            >
              {t('settings.agents.acpRegistry.retry', 'Retry')}
            </Button>
          </div>
        ) : null}
      </div>

      {loading && !snapshot ? (
        <div
          data-settings-row=""
          className="flex items-center justify-center gap-2 py-8 text-xs text-muted-foreground"
        >
          <Loader2 aria-hidden className="size-3.5 animate-spin motion-reduce:animate-none" />
          <span>{t('settings.agents.acpRegistry.loading', 'Loading ACP Registry...')}</span>
        </div>
      ) : filteredItems.length === 0 ? (
        <div
          data-settings-row=""
          className="flex flex-col items-center justify-center gap-2 py-8 text-center text-xs text-muted-foreground"
        >
          <p>
            {hasFilters
              ? t(
                  'settings.agents.acpRegistry.noMatches',
                  'No ACP Registry agents match your search.'
                )
              : t(
                  'settings.agents.acpRegistry.emptyCatalog',
                  'No ACP Registry agents are available right now.'
                )}
          </p>
          {hasFilters ? (
            <Button
              type="button"
              variant="ghost"
              size="xs"
              onClick={() => {
                setQuery('')
                setDistribution('all')
                setInstalledOnly(false)
              }}
            >
              {t('settings.agents.acpRegistry.clearFilters', 'Clear filters')}
            </Button>
          ) : null}
        </div>
      ) : (
        <div
          data-settings-row=""
          className={cn(
            'divide-y divide-border',
            filteredItems.length > 6 &&
              'scrollbar-sleek max-h-[440px] overflow-x-hidden overflow-y-auto pr-1'
          )}
        >
          {filteredItems.map((item) => (
            <AcpRegistryAgentRow
              key={item.entry.id}
              item={item}
              expanded={Boolean(expandedIds[item.entry.id])}
              installing={installingId === item.entry.id}
              removing={removingId === item.entry.id}
              onToggleExpanded={() =>
                setExpandedIds((prev) => ({ ...prev, [item.entry.id]: !prev[item.entry.id] }))
              }
              onInstall={handleInstall}
              onRemove={handleRemove}
              onRefreshAfterTerminal={() => void refreshHostState()}
            />
          ))}
        </div>
      )}
    </SettingsGroup>
  )
}
