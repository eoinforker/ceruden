import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type MutableRefObject
} from 'react'
import { useConfirmationDialog } from '@/components/dismiss/confirmation/confirmation-dialog-context'
import { useMountedRef } from '@/hooks/useMountedRef'
import { useTranslate } from '@/i18n/use-translate'

/** Prompts via Ceruden's native ConfirmationDialog before discarding unsent edits or comment drafts. */
export function useStudioCloseGuard({
  hasUnsentEdits,
  hasDraftComment,
  pendingEditCount,
  requestCloseRef,
  onClose
}: {
  hasUnsentEdits: boolean
  hasDraftComment: boolean
  pendingEditCount: number
  requestCloseRef?: MutableRefObject<(() => void) | null>
  onClose: () => void
}): {
  confirmOpen: boolean
  requestClose: () => void
  abortConfirm: () => void
} {
  const t = useTranslate()
  const confirm = useConfirmationDialog()
  const mountedRef = useMountedRef()
  const [confirmOpen, setConfirmOpen] = useState(false)
  const confirmOpenRef = useRef(false)
  const abortRef = useRef<AbortController | null>(null)

  const abortConfirm = useCallback(() => {
    abortRef.current?.abort()
  }, [])

  useEffect(() => () => abortRef.current?.abort(), [])

  const requestClose = useCallback(() => {
    if (!hasUnsentEdits && !hasDraftComment) {
      onClose()
      return
    }
    if (confirmOpenRef.current) {
      return
    }
    confirmOpenRef.current = true
    setConfirmOpen(true)
    const controller = new AbortController()
    abortRef.current = controller
    const description =
      hasUnsentEdits && hasDraftComment
        ? t(
            'perient.studio.closeGuard.descriptionBoth',
            'You have unsent visual edits and an unposted comment draft that will be discarded. Posted comments stay saved.'
          )
        : hasUnsentEdits
          ? t(
              'perient.studio.closeGuard.descriptionEdits',
              'You have {{count}} unsent edits that will be discarded. Posted comments stay saved.',
              {
                count: pendingEditCount,
                defaultValue_one:
                  'You have 1 unsent edit that will be discarded. Posted comments stay saved.'
              }
            )
          : t(
              'perient.studio.closeGuard.descriptionDraft',
              'You have an unposted comment draft that will be discarded. Posted comments stay saved.'
            )
    void confirm({
      title: t('perient.studio.closeGuard.title', 'Close Studio and discard changes?'),
      description,
      confirmLabel: t('perient.studio.closeGuard.confirm', 'Discard & close'),
      cancelLabel: t('perient.studio.closeGuard.cancel', 'Keep editing'),
      confirmVariant: 'destructive',
      initialFocus: 'cancel',
      ignoresOpeningGesture: true,
      signal: controller.signal
    })
      .then((accepted) => {
        if (accepted && mountedRef.current) {
          onClose()
        }
      })
      .finally(() => {
        if (abortRef.current === controller) {
          abortRef.current = null
        }
        confirmOpenRef.current = false
        if (mountedRef.current) {
          setConfirmOpen(false)
        }
      })
  }, [confirm, hasDraftComment, hasUnsentEdits, mountedRef, onClose, pendingEditCount, t])

  useLayoutEffect(() => {
    if (!requestCloseRef) {
      return
    }
    requestCloseRef.current = requestClose
    return () => {
      if (requestCloseRef.current === requestClose) {
        requestCloseRef.current = null
      }
    }
  }, [requestClose, requestCloseRef])

  return { confirmOpen, requestClose, abortConfirm }
}
