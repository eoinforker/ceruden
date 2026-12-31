import { AlertCircle } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'
import type { DocPreviewFileFailureReason } from '../../../../../shared/document-preview/doc-preview-scheme'
import { docPreviewFailureDetail } from './doc-preview-failure-messages'

export function DocPreviewUnavailable({
  reason,
  onOpenSource
}: {
  reason: DocPreviewFileFailureReason | null
  onOpenSource: () => void
}): React.JSX.Element {
  const t = useTranslate()
  return (
    <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-2 bg-editor-surface px-6 text-center">
      <AlertCircle className="size-6 text-muted-foreground" />
      <p className="text-sm font-medium">
        {t('auto.components.editor.HtmlDocPreview.previewUnavailableTitle', 'Preview unavailable')}
      </p>
      <p className="max-w-sm text-xs text-muted-foreground">{docPreviewFailureDetail(reason, t)}</p>
      {reason === 'too-large' ? (
        <Button className="mt-1" variant="outline" size="sm" onClick={onOpenSource}>
          {t('auto.components.editor.HtmlDocPreview.openSourceControl', 'Open source file')}
        </Button>
      ) : null}
    </div>
  )
}
