import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from 'react'
import {
  cancelHtmlTextEditScript,
  NEXT_HTML_TEXT_EDIT_MESSAGE_SCRIPT,
  parseHtmlTextEditGuestMessage,
  revertHtmlTextEditScript,
  START_HTML_TEXT_EDIT_SCRIPT,
  STOP_HTML_TEXT_EDIT_SCRIPT,
  type HtmlTextEditGuestMessage
} from '../../../../../shared/document-preview/text-edit/html-text-edit-guest-script'
import { basename } from '@/lib/path'
import { openDocPreviewSource, type DocPreviewDocument } from './doc-preview-document-actions'
import { DocPreviewTextEditSession } from './doc-preview-text-edit-session'
import { createDocPreviewTextEditToasts } from './doc-preview-text-edit-toasts'

export type DocPreviewTextEdit = {
  active: boolean
  /** Shown until the first edit of a turn, then out of the reader's way. */
  showHint: boolean
  toggle: () => void
}

/** Typing straight into a previewed HTML file: runs the page side and saves what it reports, in order. */
export function useDocPreviewTextEdit(args: {
  webviewRef: RefObject<Electron.WebviewTag | null>
  previewId: string
  document: DocPreviewDocument
  /** The file's own page is on screen and painted. */
  ready: boolean
  /** False once a link opened another page, which is a different file. */
  showsOwnFile: boolean
  otherToolActive: boolean
  documentGeneration: number
  reload: () => void
}): DocPreviewTextEdit {
  const { webviewRef, previewId, document, ready, documentGeneration, reload } = args
  const [active, setActive] = useState(false)
  const [showHint, setShowHint] = useState(false)
  const interrupted = !args.showsOwnFile || args.otherToolActive
  const [wasInterrupted, setWasInterrupted] = useState(interrupted)
  if (interrupted !== wasInterrupted) {
    setWasInterrupted(interrupted)
    if (interrupted) {
      setActive(false)
    }
  }
  // A link to another file starts over: its text is not what the reader turned this on for.
  const [editedDocument, setEditedDocument] = useState(document)
  if (document !== editedDocument) {
    setEditedDocument(document)
    setActive(false)
  }
  const session = useMemo(() => new DocPreviewTextEditSession(document), [document])
  const queueRef = useRef<Promise<void>>(Promise.resolve())
  const reloadRef = useRef(reload)
  useEffect(() => {
    reloadRef.current = reload
  }, [reload])

  const run = useCallback(
    async (script: string): Promise<unknown> => {
      try {
        return await webviewRef.current?.executeJavaScript(script, false)
      } catch {
        // The page is between documents or gone; it has nothing left to update.
        return undefined
      }
    },
    [webviewRef]
  )
  /** Saves and undos go one at a time: each builds on the file the last one left. */
  const enqueue = useCallback((task: () => Promise<void>): Promise<void> => {
    queueRef.current = queueRef.current.then(task, task)
    return queueRef.current
  }, [])

  const undoRef = useRef<() => void>(() => {})
  const toasts = useCallback(
    () =>
      createDocPreviewTextEditToasts({
        toastId: `doc-text-edit-${previewId}`,
        fileName: basename(document.filePath),
        onUndo: () => undoRef.current(),
        onReload: () => reloadRef.current(),
        onOpenSource: () => openDocPreviewSource(document)
      }),
    [document, previewId]
  )
  const undo = useCallback((): void => {
    void enqueue(async () => {
      const { id, problem } = await session.undo()
      if (problem) {
        toasts().problem(problem)
      } else if (id !== null) {
        toasts().undone()
        // The page was reloaded since that edit, so it can only show the undo by loading again.
        if ((await run(revertHtmlTextEditScript(id))) !== true) {
          reloadRef.current()
        }
      }
    })
  }, [enqueue, run, session, toasts])
  useEffect(() => {
    undoRef.current = undo
  }, [undo])

  const handle = useCallback(
    async (message: HtmlTextEditGuestMessage): Promise<void> => {
      if (message.kind === 'start') {
        const problem = session.check(message.target)
        if (problem) {
          await run(cancelHtmlTextEditScript(message.id))
          toasts().problem(problem)
        } else {
          setShowHint(false)
        }
      } else if (message.kind === 'save') {
        const problem = await session.save(message)
        if (problem) {
          await run(revertHtmlTextEditScript(message.id))
          toasts().problem(problem)
        } else {
          toasts().saved()
        }
      }
    },
    [run, session, toasts]
  )

  useEffect(() => {
    if (!active || !ready) {
      return
    }
    let live = true
    void enqueue(async () => {
      const problem = await session.load()
      if (problem && live) {
        toasts().problem(problem)
        setActive(false)
      }
    })
    void (async () => {
      await run(START_HTML_TEXT_EDIT_SCRIPT)
      while (live) {
        const message = parseHtmlTextEditGuestMessage(await run(NEXT_HTML_TEXT_EDIT_MESSAGE_SCRIPT))
        if (!message) {
          return
        }
        if (message.kind === 'exit') {
          setActive(false)
        } else if (message.kind === 'undo') {
          undoRef.current()
        } else {
          void enqueue(() => handle(message))
        }
      }
    })()
    return () => {
      live = false
      void run(STOP_HTML_TEXT_EDIT_SCRIPT).then((left) => {
        for (const item of Array.isArray(left) ? left : []) {
          const message = parseHtmlTextEditGuestMessage(item)
          if (message) {
            void enqueue(() => handle(message))
          }
        }
      })
    }
  }, [active, documentGeneration, enqueue, handle, ready, run, session, toasts])

  const toggle = useCallback((): void => {
    setActive((on) => !on)
    setShowHint(true)
    // Keys belong to the page now: Cmd/Ctrl+Z and Esc work without a click first.
    try {
      webviewRef.current?.focus()
    } catch {
      // The guest was just destroyed.
    }
  }, [webviewRef])

  return { active, showHint: active && showHint, toggle }
}
