import { useFieldError, useSubmitAttempt } from '@/components/ui/field-error'
import React, { useRef, useState } from 'react'
import { ExternalLink } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { useMountedRef } from '@/hooks/useMountedRef'
import { useAppStore } from '@/store/index'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { useTranslate } from '@/i18n/use-translate'
import { stripClientEnvironmentFooter } from '../../../../../shared/feedback/client-environment-info'
import { useSidebarFeedbackEnvironmentPrefill } from './use-sidebar-feedback-environment-prefill'
import { FeedbackUpdatePromptDialog } from './FeedbackUpdatePromptDialog'
import {
  getKnownNewerUpdate,
  saveFeedbackTextForRestart,
  takeFeedbackTextSavedForRestart,
  useRestoreFeedbackTextAfterUpdate
} from './feedback-update-prompt'
import { GITHUB_ISSUES_URL, openGitHubIssue } from './github-issue-link'
import { openHelpLink } from '../chrome/help-link-open'
import { appStoreActions } from '@/store/actions'

type SidebarFeedbackDialogProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
}

export function SidebarFeedbackDialog({
  open,
  onOpenChange
}: SidebarFeedbackDialogProps): React.JSX.Element {
  const t = useTranslate()
  // Store drafts survive sidebar collapse, which unmounts this dialog.
  const feedback = useAppStoreKey('feedbackDraft', (s) => s.feedback)
  const [attempted, setAttempted] = useSubmitAttempt(open)
  const userText = stripClientEnvironmentFooter(feedback).trim()
  const feedbackError = useFieldError(attempted && !userText)
  const { setFeedbackDraft, clearFeedbackDraft } = appStoreActions
  const [updatePromptOpen, setUpdatePromptOpen] = useState(false)
  const mountedRef = useMountedRef()
  const feedbackTextareaRef = useRef<HTMLTextAreaElement>(null)

  // Read committed text at call time so late prefill cannot overwrite typing.
  const setFeedback = React.useCallback(
    (updater: (current: string) => string) => {
      setFeedbackDraft({ feedback: updater(useAppStore.getState().feedbackDraft.feedback) })
    },
    [setFeedbackDraft]
  )

  useRestoreFeedbackTextAfterUpdate(open)

  useSidebarFeedbackEnvironmentPrefill({
    open,
    feedback,
    setFeedback,
    textareaRef: feedbackTextareaRef,
    mountedRef
  })

  const handleSubmit = async (options?: { skipUpdatePrompt?: boolean }): Promise<void> => {
    setUpdatePromptOpen(false)
    takeFeedbackTextSavedForRestart()
    if (!userText) {
      setAttempted(true)
      feedbackTextareaRef.current?.focus()
      return
    }
    // Reuse the updater's last result; never block sending on a fresh network check.
    if (!options?.skipUpdatePrompt && getKnownNewerUpdate(useAppStore.getState().updateStatus)) {
      // Saved while asking: an automatic update can restart before the user answers.
      saveFeedbackTextForRestart(userText)
      setUpdatePromptOpen(true)
      return
    }
    try {
      const opened = await openGitHubIssue(feedback.trim())
      if (opened === 'copied') {
        toast.info(
          t(
            'auto.components.sidebar.SidebarFeedbackDialog.issueCopied',
            'Your text was too long for a link, so it is on your clipboard. Paste it into the issue.'
          )
        )
      }
      clearFeedbackDraft()
      onOpenChange(false)
    } catch (error) {
      console.error('Failed to open a GitHub issue:', error)
      toast.error(
        t(
          'auto.components.sidebar.SidebarFeedbackDialog.issueOpenFailed',
          'Could not open GitHub. Your text is still here.'
        )
      )
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="max-h-[calc(100vh-3rem)] overflow-y-auto scrollbar-sleek sm:max-w-lg"
        onOpenAutoFocus={(event) => {
          event.preventDefault()
          feedbackTextareaRef.current?.focus()
        }}
      >
        <DialogHeader>
          <DialogTitle className="text-sm">
            {t('auto.components.sidebar.SidebarFeedbackDialog.0eb643f07f', 'Send feedback')}
          </DialogTitle>
          <DialogDescription className="text-xs">
            {t(
              'auto.components.sidebar.SidebarFeedbackDialog.issueDescription',
              "Tell us what's broken or what to build next. It opens as a public GitHub issue you can check, add screenshots to and post."
            )}
          </DialogDescription>
        </DialogHeader>

        <textarea
          ref={feedbackTextareaRef}
          {...feedbackError.props}
          value={feedback}
          onChange={(event) => setFeedbackDraft({ feedback: event.target.value })}
          placeholder={t(
            'auto.components.sidebar.SidebarFeedbackDialog.d46ddd66fc',
            'What could we improve?'
          )}
          aria-label={t(
            'auto.components.sidebar.SidebarFeedbackDialog.0eb643f07f',
            'Send feedback'
          )}
          rows={7}
          className="aria-invalid:border-destructive aria-invalid:ring-destructive/20 min-h-32 w-full rounded-md border border-border bg-background px-3 py-2 text-sm outline-none ring-offset-background placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
        />

        {feedbackError.hint}
        <DialogFooter
          start={
            <Button variant="ghost" onClick={(event) => openHelpLink(GITHUB_ISSUES_URL, { event })}>
              {t('auto.components.sidebar.SidebarFeedbackDialog.browseIssues', 'Browse issues')}
            </Button>
          }
        >
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            {t('auto.components.sidebar.SidebarFeedbackDialog.8bf619e4cf', 'Cancel')}
          </Button>
          <Button onClick={() => void handleSubmit()}>
            {t(
              'auto.components.sidebar.SidebarFeedbackDialog.continueOnGitHub',
              'Continue on GitHub'
            )}
            <ExternalLink />
          </Button>
        </DialogFooter>
      </DialogContent>
      {updatePromptOpen ? (
        <FeedbackUpdatePromptDialog
          onSendAnyway={() => void handleSubmit({ skipUpdatePrompt: true })}
          onClose={() => setUpdatePromptOpen(false)}
        />
      ) : null}
    </Dialog>
  )
}
