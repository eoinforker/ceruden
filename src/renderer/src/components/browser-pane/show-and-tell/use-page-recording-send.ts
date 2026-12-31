import { useCallback, useEffect, useId, useRef, useState } from 'react'
import { toast } from 'sonner'
import { appStoreActions } from '@/store/actions'
import { useAppStoreEntry } from '@/store/use-app-store-keys'
import { useTranslate } from '@/i18n/use-translate'
import { readIpcErrorDetail } from '@/runtime/errors/ipc-error'
import type { PageRecordingFrame } from '../../../../../shared/browser/page-recording/page-recording-types'
import {
  formatPageRecordingPrompt,
  type PageRecordingEntry
} from '../../../../../shared/browser/page-recording/page-recording-timeline'
import { savePageRecordingFrame } from './save-page-recording-frame'

const END_FRAME_ID = 'end'

/** Saves the pictures where the agent runs only once Send is pressed, then offers the agents. */
export function usePageRecordingSend({
  worktreeId,
  entries,
  note,
  endFrame,
  onSent
}: {
  worktreeId: string
  entries: PageRecordingEntry[]
  note: string
  endFrame: PageRecordingFrame | null
  onSent: () => void
}): {
  groupId: string
  prompt: string
  open: boolean
  preparing: boolean
  onOpenChange: (open: boolean) => void
} {
  const t = useTranslate()
  const modeId = useId()
  const groupId = useAppStoreEntry('activeGroupIdByWorktree', worktreeId) ?? worktreeId
  const [prompt, setPrompt] = useState('')
  const [open, setOpen] = useState(false)
  const [preparing, setPreparing] = useState(false)
  const savedPaths = useRef(new Map<string, string>())

  useEffect(() => () => appStoreActions.closeAgentSendPopoverTargetMode(modeId), [modeId])

  const prepare = useCallback(async (): Promise<string> => {
    const frames = entries.flatMap((entry) =>
      entry.kind === 'click' && entry.frame ? [{ id: entry.id, frame: entry.frame }] : []
    )
    if (endFrame) {
      frames.push({ id: END_FRAME_ID, frame: endFrame })
    }
    for (const { id, frame } of frames) {
      if (!savedPaths.current.has(id)) {
        savedPaths.current.set(id, await savePageRecordingFrame(worktreeId, id, frame))
      }
    }
    return formatPageRecordingPrompt(
      { entries, note },
      savedPaths.current,
      endFrame ? (savedPaths.current.get(END_FRAME_ID) ?? null) : null
    )
  }, [endFrame, entries, note, worktreeId])

  const onOpenChange = (next: boolean): void => {
    if (!next) {
      setOpen(false)
      appStoreActions.closeAgentSendPopoverTargetMode(modeId)
      return
    }
    if (preparing) {
      return
    }
    setPreparing(true)
    void prepare()
      .then(
        (ready) => {
          setPrompt(ready)
          setOpen(true)
          appStoreActions.openAgentSendPopoverTargetMode({
            id: modeId,
            worktreeId,
            source: 'browser-annotations',
            prompt: ready,
            label: t('browser.showAndTell.title', 'Show and tell'),
            launchSource: 'notes_send',
            onPromptDelivered: onSent
          })
        },
        (error: unknown) => {
          toast.error(
            t(
              'browser.showAndTell.savePicturesFailed',
              "Couldn't save the pictures for your agent: {{detail}}",
              { detail: readIpcErrorDetail(error) ?? String(error) }
            )
          )
        }
      )
      .finally(() => setPreparing(false))
  }

  return { groupId, prompt, open, preparing, onOpenChange }
}
