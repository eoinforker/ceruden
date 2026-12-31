import { lazy, Suspense, useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { holdPageForShowAndTell } from './open-show-and-tell-pages'
import { ShowAndTellButton } from './show-and-tell-button'

const ShowAndTellCard = lazy(() => import('./ShowAndTellCard'))

/** The toolbar's record button, and the card it opens over the page. */
export function ShowAndTell({
  browserPageId,
  worktreeId,
  isActive,
  canRecord,
  container,
  onBeforeStart
}: {
  browserPageId: string
  worktreeId: string
  isActive: boolean
  canRecord: boolean
  container: HTMLElement | null
  /** An armed picker would swallow the clicks meant for the page. */
  onBeforeStart: () => void
}): React.JSX.Element {
  const [open, setOpen] = useState(false)
  useEffect(() => (open ? holdPageForShowAndTell(browserPageId) : undefined), [open, browserPageId])
  return (
    <>
      <ShowAndTellButton
        open={open}
        disabled={!open && !(canRecord && container)}
        onStart={() => {
          onBeforeStart()
          setOpen(true)
        }}
      />
      {open && container
        ? createPortal(
            <Suspense fallback={null}>
              <ShowAndTellCard
                browserPageId={browserPageId}
                worktreeId={worktreeId}
                isActive={isActive}
                onClose={() => setOpen(false)}
              />
            </Suspense>,
            container
          )
        : null}
    </>
  )
}
