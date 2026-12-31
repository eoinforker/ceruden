import { useCallback, useState } from 'react'
import {
  buildRuntimeOverridesCss,
  createSnapshotStack,
  createVisualVerificationState,
  pushSnapshot,
  redoSnapshot,
  undoSnapshot,
  type AlignmentGuide,
  type ManualEditPatch,
  type StudioSnapshotStack,
  type VisualVerificationState
} from '../../../../shared/studio'

export type StudioEditSubTab = 'inspect' | 'versions' | 'diff' | 'verify' | 'motion'

/** Holds secondary Ceruden Studio workbench state (rulers, guides, snapshots, viewport checks, canvas). */
export function useStudioWorkbenchState({
  presentPatches,
  onRestorePatches
}: {
  presentPatches: readonly ManualEditPatch[]
  onRestorePatches: (patches: ManualEditPatch[]) => void
}) {
  const [rulersVisible, setRulersVisible] = useState(false)
  const [guides, setGuides] = useState<AlignmentGuide[]>([])
  const [canvasOpen, setCanvasOpen] = useState(false)
  const [editTab, setEditTab] = useState<StudioEditSubTab>('inspect')
  const [verificationState, setVerificationState] = useState<VisualVerificationState>(() =>
    createVisualVerificationState()
  )
  const [snapshotStack, setSnapshotStack] = useState<StudioSnapshotStack>(() =>
    createSnapshotStack()
  )

  const toggleRulers = useCallback(() => setRulersVisible((open) => !open), [])
  const toggleCanvas = useCallback(() => setCanvasOpen((open) => !open), [])
  const closeCanvas = useCallback(() => setCanvasOpen(false), [])

  const captureSnapshot = useCallback(
    (label: string) => {
      setSnapshotStack((prev) =>
        pushSnapshot(prev, {
          label,
          patches: presentPatches,
          overridesCss: buildRuntimeOverridesCss(presentPatches)
        })
      )
    },
    [presentPatches]
  )

  const undoVisualSnapshot = useCallback(() => {
    const next = undoSnapshot(snapshotStack)
    if (next !== snapshotStack) {
      setSnapshotStack(next)
      if (next.present) {
        onRestorePatches(next.present.patches)
      }
    }
  }, [onRestorePatches, snapshotStack])

  const redoVisualSnapshot = useCallback(() => {
    const next = redoSnapshot(snapshotStack)
    if (next !== snapshotStack) {
      setSnapshotStack(next)
      if (next.present) {
        onRestorePatches(next.present.patches)
      }
    }
  }, [onRestorePatches, snapshotStack])

  const resetWorkbenchOnNavigate = useCallback(() => {
    setGuides([])
    setVerificationState(createVisualVerificationState())
    setSnapshotStack(createSnapshotStack())
  }, [])

  return {
    rulersVisible,
    guides,
    canvasOpen,
    editTab,
    verificationState,
    snapshotStack,
    setGuides,
    setEditTab,
    setVerificationState,
    toggleRulers,
    toggleCanvas,
    closeCanvas,
    captureSnapshot,
    undoVisualSnapshot,
    redoVisualSnapshot,
    resetWorkbenchOnNavigate
  }
}
