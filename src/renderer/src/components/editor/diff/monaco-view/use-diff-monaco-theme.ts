import { useEffect, useRef, type RefObject } from 'react'
import type { editor } from 'monaco-editor'
import { useMonacoTheme } from '@/lib/editor/appearance/use-monaco-theme'
import { repaintRemovedLines } from './removed-lines-repaint'

/** The editor theme for a diff, with its removed lines kept in step when it changes. */
export function useDiffMonacoTheme(
  diffEditorRef: RefObject<editor.IStandaloneDiffEditor | null>,
  isDarkOverride?: boolean
): string {
  const theme = useMonacoTheme(isDarkOverride)
  const paintedTheme = useRef(theme)
  useEffect(() => {
    const diffEditor = diffEditorRef.current
    if (paintedTheme.current === theme) {
      return
    }
    paintedTheme.current = theme
    return diffEditor ? repaintRemovedLines(diffEditor) : undefined
  }, [diffEditorRef, theme])
  return theme
}
