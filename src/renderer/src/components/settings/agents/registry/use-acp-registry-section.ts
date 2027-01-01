import { useCallback, useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { useTranslate } from '@/i18n/use-translate'
import { appStoreActions } from '@/store/actions'
import type {
  AcpRegistryCatalogSnapshot,
  AcpRegistryDistributionKind
} from '../../../../../../shared/acp/acp-registry-types'

async function runWithFinalizer(work: () => Promise<void>, onFinally: () => void): Promise<void> {
  try {
    await work()
  } finally {
    onFinally()
  }
}

export function useAcpRegistrySection({
  api,
  isLocal
}: {
  api: NonNullable<typeof window.api>['acpRegistry'] | undefined
  isLocal: boolean
}) {
  const t = useTranslate()
  const [snapshot, setSnapshot] = useState<AcpRegistryCatalogSnapshot | null>(null)
  const [loading, setLoading] = useState(false)
  const [refreshing, setRefreshing] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)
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
      await runWithFinalizer(
        async () => {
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
          }
        },
        () => {
          if (mountedRef.current) {
            setLoading(false)
            setRefreshing(false)
          }
        }
      )
    },
    [api, isLocal, t]
  )

  useEffect(() => {
    void loadCatalog(false)
  }, [loadCatalog])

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
      await runWithFinalizer(
        async () => {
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
          }
        },
        () => {
          if (mountedRef.current) {
            setInstallingId(null)
          }
        }
      )
    },
    [api, refreshHostState, t]
  )

  const handleRemove = useCallback(
    async (id: string): Promise<void> => {
      if (!api) {
        return
      }
      setRemovingId(id)
      await runWithFinalizer(
        async () => {
          try {
            const result = await api.remove(id)
            if (!result.ok) {
              toast.error(
                result.error ??
                  t(
                    'settings.agents.acpRegistry.removeFailed',
                    'Could not remove agent from Ceruden.'
                  )
              )
              return
            }
            toast.success(
              t('settings.agents.acpRegistry.removeSuccess', 'Removed agent from Ceruden.')
            )
            await refreshHostState()
          } catch {
            toast.error(
              t('settings.agents.acpRegistry.removeFailed', 'Could not remove agent from Ceruden.')
            )
          }
        },
        () => {
          if (mountedRef.current) {
            setRemovingId(null)
          }
        }
      )
    },
    [api, refreshHostState, t]
  )

  return {
    snapshot,
    loading,
    refreshing,
    loadError,
    installingId,
    removingId,
    loadCatalog,
    refreshHostState,
    handleInstall,
    handleRemove
  }
}
