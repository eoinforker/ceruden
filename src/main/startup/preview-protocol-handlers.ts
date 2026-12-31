import { protocol } from 'electron'
import { OWN_BACKGROUND_SCHEME } from '../../shared/appearance/own-background'
import { CONNECTOR_AVATAR_SCHEME } from '../../shared/connector-avatar-scheme'
import { MEDIA_PREVIEW_SCHEME } from '../../shared/file-preview/media-preview-scheme'
import { JIRA_IMAGE_SCHEME } from '../../shared/jira/jira-attachment-image'
import type { JiraAttachmentImageReader } from '../jira/attachments/image-protocol'

/** Default-session preview schemes; DOC_PREVIEW_SCHEME registers lazily on first preview grant/attach. */
export function installPreviewProtocolHandlers(readJiraImage?: JiraAttachmentImageReader): void {
  protocol.handle(MEDIA_PREVIEW_SCHEME, async (request) => {
    const { handleMediaPreviewRequest } = await import('../media/media-preview-protocol')
    return handleMediaPreviewRequest(request)
  })
  protocol.handle(JIRA_IMAGE_SCHEME, async (request) => {
    const { handleJiraImageRequest } = await import('../jira/attachments/image-protocol')
    return handleJiraImageRequest(request, readJiraImage)
  })
  protocol.handle(CONNECTOR_AVATAR_SCHEME, async (request) => {
    const { handleConnectorAvatarRequest } =
      await import('../connector-avatars/connector-avatar-protocol')
    return handleConnectorAvatarRequest(request)
  })
  protocol.handle(OWN_BACKGROUND_SCHEME, async (request) => {
    const { ownBackgroundFiles } = await import('../own-background/own-background-ipc')
    return ownBackgroundFiles().respond(request)
  })
}
