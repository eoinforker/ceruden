import { RailPageEmpty } from '@/components/rail-page/RailPageEmpty'
import { Files, Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'
import {
  CerudenSignInButton,
  CerudenSignInWaitNotice
} from '../ceruden-profiles/CerudenSignInProgress'

export function ArtifactsPageErrorBanner({
  error,
  loading,
  onRetry
}: {
  error: string
  loading: boolean
  onRetry: () => void
}): React.JSX.Element {
  const t = useTranslate()
  return (
    <div
      role="alert"
      className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-destructive/30 bg-destructive/10 px-(--rail-page-gutter) py-2"
    >
      <p className="min-w-0 flex-1 text-xs text-destructive">{error}</p>
      <Button type="button" variant="outline" size="xs" disabled={loading} onClick={onRetry}>
        {t('auto.components.artifacts.ArtifactsPage.retry', 'Retry')}
      </Button>
    </div>
  )
}

export function ArtifactsPageAuthState({
  needsReconnect,
  configured
}: {
  needsReconnect: boolean
  configured: boolean
}): React.JSX.Element {
  const t = useTranslate()
  if (!configured) {
    return (
      <RailPageEmpty
        icon={Files}
        title={t('artifacts.notOpenYet.title', "Sharing isn't open yet")}
        description={t(
          'artifacts.notOpenYet.description',
          'Public links need a Ceruden account, and accounts are coming later. Your files stay on this computer.'
        )}
      />
    )
  }
  return (
    <RailPageEmpty
      icon={Files}
      title={
        needsReconnect
          ? t(
              'auto.components.artifacts.ArtifactsPage.reconnectHeading',
              'Sign in to Ceruden again'
            )
          : t(
              'auto.components.artifacts.ArtifactsPage.shareSignInHeading',
              'Sign in to share artifacts'
            )
      }
      description={
        needsReconnect
          ? t(
              'auto.components.artifacts.ArtifactsPage.reconnectCopy',
              'Sign in again to view and manage the artifacts shared through your account.'
            )
          : t(
              'auto.components.artifacts.ArtifactsPage.shareSignInCopy',
              'Use your Ceruden account to upload artifacts and manage their public links.'
            )
      }
    >
      <CerudenSignInButton size="sm">
        {needsReconnect
          ? t('auto.components.artifacts.ArtifactsPage.signInAgainAction', 'Sign in again')
          : t('auto.components.artifacts.ArtifactsPage.signIn', 'Sign in to Ceruden')}
      </CerudenSignInButton>
      <CerudenSignInWaitNotice className="w-full justify-center" />
    </RailPageEmpty>
  )
}

export function ArtifactsPageEmptyState({
  hasMore,
  loadingMore,
  publishingBlocked,
  publishingBlockedByTeam,
  onLoadMore,
  onOpenArtifactsSettings
}: {
  hasMore: boolean
  loadingMore: boolean
  publishingBlocked: boolean
  publishingBlockedByTeam: boolean
  onLoadMore: () => void
  onOpenArtifactsSettings: () => void
}): React.JSX.Element {
  const t = useTranslate()
  return (
    <RailPageEmpty
      icon={Files}
      title={
        hasMore
          ? t(
              'auto.components.artifacts.ArtifactsPage.moreAvailable',
              'More artifacts are available'
            )
          : publishingBlocked || publishingBlockedByTeam
            ? t('auto.components.artifacts.ArtifactsPage.publishingOff', 'Publishing is turned off')
            : t('auto.components.artifacts.ArtifactsPage.empty', 'No shared artifacts')
      }
      description={
        hasMore
          ? t(
              'auto.components.artifacts.ArtifactsPage.moreAvailableCopy',
              'Load the next page to continue.'
            )
          : publishingBlockedByTeam
            ? t('settings.artifacts.teamDisabled', 'Artifact sharing is turned off by your team.')
            : publishingBlocked
              ? t(
                  'auto.components.artifacts.ArtifactsPage.publishingOffCopy',
                  'Nothing on this device can create a public artifact link yet. Allow publishing in Settings → Artifacts, then share from an open HTML or Markdown file or ask your agent.'
                )
              : t(
                  'auto.components.artifacts.ArtifactsPage.emptyCopy',
                  'Open an HTML or Markdown file and select Share as artifact, or ask your agent to share it.'
                )
      }
    >
      {!hasMore && publishingBlocked && !publishingBlockedByTeam ? (
        <Button type="button" variant="outline" size="sm" onClick={onOpenArtifactsSettings}>
          {t('auto.components.artifacts.ArtifactsPage.openArtifactsSettings', 'Artifact settings')}
        </Button>
      ) : null}
      {hasMore ? (
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={loadingMore}
          onClick={onLoadMore}
        >
          {loadingMore ? <Loader2 className="animate-spin" /> : null}
          {t('auto.components.artifacts.ArtifactCollection.loadMore', 'Load more')}
        </Button>
      ) : null}
    </RailPageEmpty>
  )
}
