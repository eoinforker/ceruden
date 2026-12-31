import { useEffect, useMemo, useRef, useState } from 'react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'
import { reviewCerudenYamlApproval } from '@/runtime/repo-hooks/ensure-hooks-confirmed'
import {
  isDesktopHookRepoTrusted,
  showCerudenYamlReviewInspectionError
} from '@/runtime/repo-hooks/hook-script-confirmation'
import {
  isPairedRuntimeHostId,
  readPairedHostCerudenHookTrust,
  reposForPairedHookTrustHost,
  subscribePairedHostCerudenHookTrust
} from '@/runtime/repo-hooks/remote-ceruden-hook-trust'
import { useAppStore } from '@/store/index'
import { useAppStoreEntry, useAppStoreKey } from '@/store/use-app-store-keys'
import type { ExecutionHostId } from '../../../../../../shared/execution-host/execution-host'
import type { PersistedTrustedCerudenHooks } from '../../../../../../shared/workspace-setup/ceruden-yaml-hook-types'
import { SearchableSetting } from '../../section-layout/SearchableSetting'
import { searchKeywords } from '../../search/settings-search-keywords'
import { appStoreActions } from '@/store/actions'

type CerudenYamlApprovalRowProps = {
  repoId: string
  hostId: ExecutionHostId
  hasSharedSetup: boolean
  forceVisible?: boolean
}

export async function requestSettingsCerudenYamlApproval(
  repoId: string,
  scriptKind: 'setup' | 'archive',
  hostId: ExecutionHostId,
  signal: AbortSignal,
  onSettled: () => void,
  getState: () => ReturnType<typeof useAppStore.getState> = useAppStore.getState
): Promise<void> {
  try {
    const result = await reviewCerudenYamlApproval(
      getState,
      repoId,
      scriptKind,
      hostId,
      'settings',
      undefined,
      signal
    )
    if (
      !signal.aborted &&
      result.decision === 'skip' &&
      result.skipReason === 'inspection-failed'
    ) {
      showCerudenYamlReviewInspectionError()
    }
  } catch (error) {
    if (!signal.aborted) {
      console.error('Failed to review ceruden.yaml approval:', error)
      showCerudenYamlReviewInspectionError()
    }
  } finally {
    if (!signal.aborted) {
      onSettled()
    }
  }
}

export function CerudenYamlApprovalRow({
  repoId,
  hostId,
  hasSharedSetup,
  forceVisible = false
}: CerudenYamlApprovalRowProps): React.JSX.Element {
  const t = useTranslate()
  const isPairedHost = isPairedRuntimeHostId(hostId)
  const [pending, setPending] = useState(false)
  const [pairedTrustState, setPairedTrustState] = useState<{
    hostId: ExecutionHostId
    trust: PersistedTrustedCerudenHooks | null
    status: 'loading' | 'ready' | 'error'
  }>({ hostId, trust: null, status: isPairedHost ? 'loading' : 'ready' })
  const abortRef = useRef<AbortController | null>(null)
  useEffect(
    () => () => {
      abortRef.current?.abort()
      abortRef.current = null
    },
    []
  )
  useEffect(() => {
    if (!isPairedHost) {
      return
    }
    const controller = new AbortController()
    let revision = 0
    let status: 'loading' | 'ready' | 'error' = 'loading'
    const applyTrust = (trust: PersistedTrustedCerudenHooks): void => {
      revision += 1
      status = 'ready'
      setPairedTrustState({ hostId, trust, status: 'ready' })
    }
    const unsubscribe = subscribePairedHostCerudenHookTrust(hostId, (trust) => {
      if (!controller.signal.aborted) {
        applyTrust(trust)
      }
    })
    const loadTrust = (): void => {
      const readRevision = revision
      status = 'loading'
      void readPairedHostCerudenHookTrust(hostId, {
        signal: controller.signal,
        background: true
      }).then(
        (trust) => {
          if (!controller.signal.aborted && revision === readRevision) {
            applyTrust(trust ?? {})
          }
        },
        () => {
          if (!controller.signal.aborted && revision === readRevision) {
            status = 'error'
            setPairedTrustState({ hostId, trust: null, status: 'error' })
          }
        }
      )
    }
    loadTrust()
    const retryOnFocus = (): void => {
      if (!controller.signal.aborted && status === 'error') {
        loadTrust()
      }
    }
    window.addEventListener('focus', retryOnFocus)
    return () => {
      controller.abort()
      unsubscribe()
      window.removeEventListener('focus', retryOnFocus)
    }
  }, [hostId, isPairedHost])
  const repos = useAppStoreKey('repos')
  const projectGroups = useAppStoreKey('projectGroups')
  const repoTrust = useAppStoreEntry('trustedCerudenHooks', repoId)
  const pairedTrustLoading =
    isPairedHost && (pairedTrustState.hostId !== hostId || pairedTrustState.status === 'loading')
  const pairedTrustError =
    isPairedHost && pairedTrustState.hostId === hostId && pairedTrustState.status === 'error'
  // Why 'archive': folders require repo-wide trust for archive scripts, matching delete checks.
  const isApproved = useMemo(() => {
    const trustedCerudenHooks: PersistedTrustedCerudenHooks = isPairedHost
      ? pairedTrustState.hostId === hostId && pairedTrustState.trust
        ? pairedTrustState.trust
        : {}
      : repoTrust
        ? { [repoId]: repoTrust }
        : {}
    const trustRepos = isPairedHost ? [...reposForPairedHookTrustHost(repos, hostId)] : repos
    return isDesktopHookRepoTrusted(
      { repos: trustRepos, projectGroups, trustedCerudenHooks },
      repoId,
      'workspace',
      'archive',
      hostId
    )
  }, [repos, projectGroups, isPairedHost, pairedTrustState, repoTrust, repoId, hostId])
  const clearCerudenHookTrustForRepo = appStoreActions.clearCerudenHookTrustForRepo

  const title = t(
    'components.settings.RepositoryHooksSection.cerudenYamlApprovalTitle',
    'ceruden.yaml scripts'
  )
  const description = t(
    'components.settings.RepositoryHooksSection.cerudenYamlApprovalDescription',
    'Approve shared repository scripts to run without prompting.'
  )

  const handleApprove = (): void => {
    abortRef.current?.abort()
    const controller = new AbortController()
    abortRef.current = controller
    setPending(true)
    void requestSettingsCerudenYamlApproval(
      repoId,
      hasSharedSetup ? 'setup' : 'archive',
      hostId,
      controller.signal,
      () => {
        if (abortRef.current === controller) {
          abortRef.current = null
          setPending(false)
        }
      }
    )
  }

  return (
    <SearchableSetting
      title={title}
      description={description}
      className="py-4"
      forceVisible={forceVisible}
      keywords={searchKeywords(
        [
          {
            key: 'auto.components.settings.repository.search.603c68b68c',
            fallback: 'ceruden.yaml'
          },
          {
            key: 'components.settings.RepositoryHooksSection.keywordApprove',
            fallback: 'approve'
          },
          {
            key: 'components.settings.RepositoryHooksSection.keywordApproval',
            fallback: 'approval'
          },
          { key: 'components.settings.RepositoryHooksSection.keywordTrust', fallback: 'trust' },
          { key: 'components.settings.RepositoryHooksSection.keywordRevoke', fallback: 'revoke' },
          {
            key: 'auto.components.settings.repository.search.8655e3387b',
            fallback: 'hooks',
            aliases: ['scripts']
          }
        ],
        t
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h5 className="text-sm font-semibold">{title}</h5>
            {pairedTrustLoading ? (
              <Badge variant="outline">
                {t('auto.components.settings.RepositoryHooksSection.673a7fd10e', 'Checking...')}
              </Badge>
            ) : pairedTrustError ? null : isApproved ? (
              <Badge variant="success">
                {t('components.settings.RepositoryHooksSection.cerudenYamlApproved', 'Approved')}
              </Badge>
            ) : (
              <Badge variant="warning">
                {t(
                  'components.settings.RepositoryHooksSection.cerudenYamlNeedsApproval',
                  'Needs approval'
                )}
              </Badge>
            )}
          </div>
          <p className="text-xs text-muted-foreground">{description}</p>
        </div>
        {isApproved ? (
          <Button
            type="button"
            variant="ghost"
            size="xs"
            onClick={() => clearCerudenHookTrustForRepo(repoId, hostId)}
            aria-label={t(
              'components.settings.RepositoryHooksSection.revokeCerudenYamlApprovalAria',
              'Revoke approval of ceruden.yaml scripts'
            )}
          >
            {t('components.settings.RepositoryHooksSection.revokeCerudenYamlApproval', 'Revoke')}
          </Button>
        ) : (
          <Button
            type="button"
            variant="outline"
            size="xs"
            disabled={pending || pairedTrustLoading}
            onClick={handleApprove}
            aria-label={t(
              'components.settings.RepositoryHooksSection.approveCerudenYamlAria',
              'Approve ceruden.yaml scripts'
            )}
          >
            {t('components.settings.RepositoryHooksSection.approveCerudenYaml', 'Approve')}
          </Button>
        )}
      </div>
    </SearchableSetting>
  )
}
