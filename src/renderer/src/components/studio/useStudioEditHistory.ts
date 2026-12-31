import { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react'
import {
  buildResetElementPatch,
  buildRuntimeOverridesCss,
  buildStylePatch,
  buildTextPatch,
  clearEditHistory,
  collapsePatchesByTarget,
  countPendingEdits,
  createManualEditHistory,
  emptyManualEditStyles,
  pushEditPatch,
  redoEditPatch,
  undoEditPatch,
  type ManualEditPatch,
  type ManualEditStyles,
  type SelectedElementSnapshot
} from '../../../../shared/studio'

/** Manages live Studio manual-edit patch history, derived CSS overrides, and selected-element state. */
export function useStudioEditHistory(selected: SelectedElementSnapshot | null) {
  const [history, setHistory] = useState(() => createManualEditHistory())
  const selectedRef = useRef(selected)
  useLayoutEffect(() => {
    selectedRef.current = selected
  }, [selected])

  const collapsed = useMemo(() => collapsePatchesByTarget(history.present), [history.present])
  const overridesCss = useMemo(() => buildRuntimeOverridesCss(history.present), [history.present])
  const pendingEditCount = useMemo(() => countPendingEdits(history.present), [history.present])
  const selectedCollapsed = useMemo(
    () => (selected ? collapsed.find((entry) => entry.targetId === selected.id) : undefined),
    [collapsed, selected]
  )
  const effectiveStyles = useMemo<ManualEditStyles>(
    () =>
      selected ? { ...selected.styles, ...selectedCollapsed?.styles } : emptyManualEditStyles(),
    [selected, selectedCollapsed]
  )
  const effectiveText = selectedCollapsed?.text?.value ?? selected?.text ?? ''

  const handleUndo = useCallback(() => setHistory(undoEditPatch), [])
  const handleRedo = useCallback(() => setHistory(redoEditPatch), [])
  const handleResetAll = useCallback(() => setHistory((prev) => clearEditHistory(prev)), [])

  const handleRestorePatches = useCallback((patches: ManualEditPatch[]) => {
    setHistory((prev) => ({
      past: [...prev.past, prev.present].slice(-100),
      present: patches.slice(),
      future: []
    }))
  }, [])

  const handleResetHistory = useCallback(() => {
    setHistory((prev) =>
      prev.present.length === 0 && prev.past.length === 0 && prev.future.length === 0
        ? prev
        : createManualEditHistory()
    )
  }, [])

  /** Forgets edits the page has taken over; undoing them would bring a stale preview back. */
  const handleSettlePatches = useCallback((settled: readonly ManualEditPatch[]) => {
    const ids = new Set(settled.map((patch) => patch.id))
    setHistory((prev) =>
      createManualEditHistory(prev.present.filter((patch) => !ids.has(patch.id)))
    )
  }, [])

  const handleBridgeTextCommit = useCallback(
    (targetId: string, selector: string, value: string) => {
      const current = selectedRef.current
      const previousText = current?.id === targetId ? current.text : ''
      setHistory((prev) =>
        pushEditPatch(
          prev,
          buildTextPatch({
            targetId,
            selector,
            label: current?.label ?? selector,
            previousText,
            value
          })
        )
      )
    },
    []
  )

  const handleChangeStyles = useCallback(
    (styles: Partial<ManualEditStyles>) => {
      if (!selected) {
        return
      }
      const { id: targetId, selector, label } = selected
      setHistory((prev) =>
        pushEditPatch(prev, buildStylePatch({ targetId, selector, label, styles }))
      )
    },
    [selected]
  )

  const handleChangeText = useCallback(
    (value: string) => {
      if (!selected?.isTextLeaf) {
        return
      }
      const { id: targetId, selector, label, text: previousText } = selected
      setHistory((prev) =>
        pushEditPatch(prev, buildTextPatch({ targetId, selector, label, previousText, value }))
      )
    },
    [selected]
  )

  const handleResetElement = useCallback(() => {
    if (!selected) {
      return
    }
    const { id: targetId, selector, label } = selected
    setHistory((prev) => pushEditPatch(prev, buildResetElementPatch({ targetId, selector, label })))
  }, [selected])

  return {
    history,
    collapsed,
    overridesCss,
    pendingEditCount,
    selectedCollapsed,
    effectiveStyles,
    effectiveText,
    handleUndo,
    handleRedo,
    handleResetAll,
    handleRestorePatches,
    handleResetHistory,
    handleSettlePatches,
    handleBridgeTextCommit,
    handleChangeStyles,
    handleChangeText,
    handleResetElement
  }
}
