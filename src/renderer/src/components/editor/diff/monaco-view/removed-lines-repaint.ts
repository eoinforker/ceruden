import type * as Monaco from 'monaco-editor'
import { ensurePierreThemes } from '@/lib/monaco-languages/markdown-monaco-theme-rules'

// Retokenizing has no public event; the second pass covers a slow one.
const REPAINT_DELAYS_MS = [80, 500]

/** Redraws an inline diff's removed lines; Monaco keeps the colors they were first drawn with. */
export function repaintRemovedLines(diffEditor: Monaco.editor.IDiffEditor): () => void {
  const timers = REPAINT_DELAYS_MS.map((delay) =>
    window.setTimeout(() => {
      // Monaco rebuilds those lines only when an option they are drawn with changes.
      diffEditor.updateOptions({ renderIndicators: false })
      diffEditor.updateOptions({ renderIndicators: true })
    }, delay)
  )
  const stop = (): void => timers.forEach((timer) => window.clearTimeout(timer))
  diffEditor.onDidDispose(stop)
  return stop
}

/** The first diff can be drawn before Ceruden's code colors have loaded. */
export function repaintEarlyDiffsOnceThemed(monaco: Pick<typeof Monaco, 'editor'>): void {
  const early = new Set<Monaco.editor.IDiffEditor>()
  const created = monaco.editor.onDidCreateDiffEditor((diffEditor) => {
    early.add(diffEditor)
    diffEditor.onDidDispose(() => early.delete(diffEditor))
  })
  void ensurePierreThemes(monaco).then(
    () => {
      created.dispose()
      early.forEach(repaintRemovedLines)
    },
    // A failed load retries when the first file needs colors.
    () => created.dispose()
  )
}
