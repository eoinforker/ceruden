import { useEffect } from 'react'
import { useAppStore } from '@/store/index'
import { subscribeAppStoreKeys } from '@/store/use-app-store-keys'

/** Below this both sidebars leave the workspace too narrow to read. */
const ROOMY_WINDOW_WIDTH = 960

/** Shrinking the window folds the right sidebar beside an open left one; widening it again brings it back. */
export function useNarrowWindowRightSidebar(): void {
  useEffect(() => {
    let width = window.innerWidth
    let folded = false
    // Opened by hand: nothing is left to bring back.
    const unsubscribe = subscribeAppStoreKeys(['rightSidebarOpen'], () => {
      if (useAppStore.getState().rightSidebarOpen) {
        folded = false
      }
    })
    const onResize = (): void => {
      const wasRoomy = width >= ROOMY_WINDOW_WIDTH
      width = window.innerWidth
      const roomy = width >= ROOMY_WINDOW_WIDTH
      if (wasRoomy === roomy) {
        return
      }
      const { rightSidebarOpen, sidebarOpen, setRightSidebarOpen } = useAppStore.getState()
      if (roomy) {
        if (folded) {
          setRightSidebarOpen(true)
        }
        folded = false
      } else if (rightSidebarOpen && sidebarOpen) {
        setRightSidebarOpen(false)
        folded = true
      }
    }
    window.addEventListener('resize', onResize)
    return () => {
      window.removeEventListener('resize', onResize)
      unsubscribe()
    }
  }, [])
}
