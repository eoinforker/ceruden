import { useCallback, useEffect, useRef, useState, type RefObject } from 'react'
import { useMountedRef } from '@/hooks/useMountedRef'
import { collapsePatchesByTarget, type ManualEditPatch } from '../../../../../shared/studio'
import { pickedElementSelector, readPickedSources } from '../studio-element-sources'
import type { useStudioSettlingEdits } from '../useStudioSettlingEdits'
import type { PlannedFile, RefusedEdit, StudioSavePlan } from './plan-studio-save'
import { openSourceAccess, type SourceAccess } from './source-access'

/** `differs`: the page updated but another style wins. `waiting`: it has not updated yet. */
export type PageAfterSave = 'unknown' | 'matches' | 'differs' | 'waiting'

export type SaveToCodeState =
  | { phase: 'idle' }
  | { phase: 'working' }
  | ({ phase: 'confirm' } & StudioSavePlan)
  | { phase: 'refused'; refused: RefusedEdit[] }
  | { phase: 'saved'; files: PlannedFile[]; refused: RefusedEdit[]; page: PageAfterSave }
  | { phase: 'undone'; files: PlannedFile[] }
  | { phase: 'undo-refused'; files: PlannedFile[]; kept: string[] }

const PAGE_UPDATE_WAIT_MS = 6_000

/** The parser is large, so it loads with the first save. */
async function loadPlanner() {
  const [{ planStudioSave }, { readPageElements }] = await Promise.all([
    import('./plan-studio-save'),
    import('./read-page-elements')
  ])
  return { planStudioSave, readPageElements }
}

/** Writes Studio's visual edits into the source files themselves, with no agent involved. */
export function useSaveToCode({
  browserPageId,
  worktreeId,
  webviewRef,
  patches,
  settling
}: {
  browserPageId: string
  worktreeId?: string
  webviewRef: RefObject<Electron.WebviewTag | null>
  patches: readonly ManualEditPatch[]
  settling: ReturnType<typeof useStudioSettlingEdits>
}) {
  const [state, setState] = useState<SaveToCodeState>({ phase: 'idle' })
  const mountedRef = useMountedRef()
  const accessRef = useRef<SourceAccess | null>(null)
  const plannedPatchesRef = useRef<readonly ManualEditPatch[]>([])
  const busyRef = useRef(false)
  const waitTimerRef = useRef<number | undefined>(undefined)
  const { begin, cancel } = settling

  useEffect(() => () => window.clearTimeout(waitTimerRef.current), [])

  const show = useCallback(
    (next: SaveToCodeState) => {
      busyRef.current = next.phase === 'working'
      if (mountedRef.current) {
        setState(next)
      }
    },
    [mountedRef]
  )

  const write = useCallback(
    async (plan: StudioSavePlan) => {
      const access = accessRef.current
      if (!access) {
        return
      }
      show({ phase: 'working' })
      const saving = new Set(plan.files.flatMap((file) => file.targetIds))
      const setPage = (page: PageAfterSave): void => {
        window.clearTimeout(waitTimerRef.current)
        if (mountedRef.current) {
          setState((now) => (now.phase === 'saved' ? { ...now, page } : now))
        }
      }
      begin(
        plannedPatchesRef.current.filter((patch) => saving.has(patch.targetId)),
        (unmatched) => setPage(unmatched.length > 0 ? 'differs' : 'matches')
      )
      const files: PlannedFile[] = []
      const refused = [...plan.refused]
      for (const file of plan.files) {
        const written = access.hasUnsavedEdits(file.path)
          ? 'unsaved'
          : await access.write(file.path, file.before, file.after).then(
              (ok) => (ok ? null : 'changed'),
              () => 'write-failed' as const
            )
        if (written === null) {
          files.push(file)
        } else {
          refused.push(
            ...file.targetIds.map((targetId) => ({
              targetId,
              label: file.path,
              refusal: { code: written } as const
            }))
          )
        }
      }
      if (files.length === 0) {
        cancel()
        show({ phase: 'refused', refused })
        return
      }
      show({ phase: 'saved', files, refused, page: 'unknown' })
      waitTimerRef.current = window.setTimeout(() => setPage('waiting'), PAGE_UPDATE_WAIT_MS)
    },
    [begin, cancel, mountedRef, show]
  )

  const prepare = useCallback(async (): Promise<StudioSavePlan> => {
    const edits = collapsePatchesByTarget(patches)
    const refuseAll = (code: 'remote' | 'no-place'): StudioSavePlan => ({
      files: [],
      shared: [],
      refused: edits.map(({ targetId, label }) => ({ targetId, label, refusal: { code } }))
    })
    const access = worktreeId ? openSourceAccess(worktreeId) : null
    accessRef.current = access
    const webview = webviewRef.current
    if (!access || !webview) {
      return refuseAll(access ? 'no-place' : 'remote')
    }
    const ids = edits.map((edit) => edit.targetId)
    const [{ planStudioSave, readPageElements }, sources] = await Promise.all([
      loadPlanner(),
      readPickedSources(browserPageId, ids.map(pickedElementSelector))
    ])
    const page = await readPageElements(webview, ids)
    return planStudioSave({
      access,
      edits,
      sourceOf: (targetId) => sources.get(pickedElementSelector(targetId)),
      pageElement: (targetId) => page.elements[targetId],
      remPx: page.remPx
    })
  }, [browserPageId, patches, webviewRef, worktreeId])

  const save = useCallback(async () => {
    if (busyRef.current || patches.length === 0) {
      return
    }
    window.clearTimeout(waitTimerRef.current)
    plannedPatchesRef.current = patches
    show({ phase: 'working' })
    const plan = await prepare().catch((): StudioSavePlan => ({
      files: [],
      shared: [],
      refused: [{ targetId: '', label: '', refusal: { code: 'unreadable' } }]
    }))
    if (plan.files.length === 0) {
      show({ phase: 'refused', refused: plan.refused })
    } else if (plan.shared.length > 0) {
      show({ phase: 'confirm', ...plan })
    } else {
      await write(plan)
    }
  }, [patches, prepare, show, write])

  const undo = useCallback(
    async (files: PlannedFile[]) => {
      const access = accessRef.current
      if (busyRef.current || !access) {
        return
      }
      window.clearTimeout(waitTimerRef.current)
      cancel()
      show({ phase: 'working' })
      const kept: string[] = []
      for (const file of files) {
        const ok =
          !access.hasUnsavedEdits(file.path) &&
          (await access.write(file.path, file.after, file.before).catch(() => false))
        if (!ok) {
          kept.push(file.path)
        }
      }
      show(kept.length > 0 ? { phase: 'undo-refused', files, kept } : { phase: 'undone', files })
    },
    [cancel, show]
  )

  const dismiss = useCallback(() => {
    window.clearTimeout(waitTimerRef.current)
    show({ phase: 'idle' })
  }, [show])

  /** A full reload already shows the written file, so there is nothing left to wait for. */
  const pageReloaded = useCallback(() => {
    window.clearTimeout(waitTimerRef.current)
    cancel()
    setState((now) =>
      now.phase === 'confirm'
        ? { phase: 'idle' }
        : now.phase === 'saved'
          ? { ...now, page: 'unknown' }
          : now
    )
  }, [cancel])

  return { state, save, write, undo, dismiss, pageReloaded }
}
