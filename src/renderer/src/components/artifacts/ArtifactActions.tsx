import { Copy, ExternalLink, Loader2, MoreHorizontal, Quote, Trash2 } from 'lucide-react'
import type { ArtifactListItem } from '../../../../shared/artifacts/artifacts'
import { addNativeChatCitation } from '@/components/native-chat/composer/cite/native-chat-cite-store'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useTranslate } from '@/i18n/use-translate'
import { useWebTeamInviteReadOnly } from '@/web/pairing/web-team-invite-session'
import { artifactName, artifactTypeLabel } from './artifact-display-labels'
import { copyArtifactLink, openArtifactInBrowser } from './artifact-link-actions'

type ArtifactActionsProps = {
  /** This artifact is being deleted: the menu button shows a spinner. */
  deleting: boolean
  /** A delete is running (this one or a batch), so Delete is disabled until it settles. */
  deleteDisabled: boolean
  item: ArtifactListItem
  onDelete: (item: ArtifactListItem) => void
}

export function ArtifactActions({
  deleting,
  deleteDisabled,
  item,
  onDelete
}: ArtifactActionsProps): React.JSX.Element {
  const t = useTranslate()
  const readOnly = useWebTeamInviteReadOnly()
  return (
    <div
      className="flex shrink-0 items-center gap-2"
      aria-label={t('auto.components.artifacts.actions', 'Artifact actions')}
    >
      {!readOnly ? (
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() =>
            addNativeChatCitation({
              id: `artifact:${item.artifact.slug}`,
              kind: 'artifact',
              title: artifactName(item),
              subtitle: artifactTypeLabel(item, t),
              url: item.shareUrl,
              sourceId: item.artifact.slug
            })
          }
        >
          <Quote />
          {t('components.native-chat.cite.button', 'Cite')}
        </Button>
      ) : null}
      <Button size="sm" onClick={() => void copyArtifactLink(item.shareUrl)}>
        <Copy />
        {t('auto.components.artifacts.copyLink', 'Copy link')}
      </Button>
      <Tooltip>
        <TooltipTrigger asChild>
          <Button
            variant="ghost"
            size="icon-sm"
            className="text-muted-foreground hover:text-foreground"
            onClick={() => openArtifactInBrowser(item.shareUrl)}
            aria-label={t('auto.components.artifacts.openInBrowser', 'Open in browser')}
          >
            <ExternalLink />
          </Button>
        </TooltipTrigger>
        <TooltipContent side="bottom" sideOffset={6}>
          {t('auto.components.artifacts.openInBrowser', 'Open in browser')}
        </TooltipContent>
      </Tooltip>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            className="text-muted-foreground hover:text-foreground"
            // Not disabled while deleting: disabling the focused button would drop focus to body.
            aria-busy={deleting || undefined}
            aria-label={t(
              'auto.components.artifacts.ArtifactActions.more',
              'More artifact actions'
            )}
          >
            {deleting ? <Loader2 className="animate-spin" /> : <MoreHorizontal />}
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-48">
          <DropdownMenuItem
            variant="destructive"
            disabled={deleteDisabled}
            onSelect={() => onDelete(item)}
          >
            <Trash2 className="size-3.5" />
            {t('auto.components.artifacts.ArtifactsPage.deleteArtifact', 'Delete artifact')}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  )
}
