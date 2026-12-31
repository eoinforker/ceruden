import { useEffect, useMemo, useRef, useState } from 'react'
import {
  editLook,
  formatLookFile,
  parseLookFile,
  type LookFile,
  type LookVersion
} from '../../../../../shared/browser/saved-look/look-file'

const SAVE_DELAY_MS = 600

export type LookDocument = {
  look: LookFile
  /** The version on the board: the newest, unless you picked another. */
  shown: LookVersion
  isNewest: boolean
  /** Why the file on disk can't be read right now; the board keeps the last good one. */
  problem: string | null
  show: (versionId: string) => void
  edit: (change: Partial<LookVersion>) => void
  saveNow: () => void
}

export function useLookDocument(
  content: string,
  onContentChange: (content: string) => void,
  onSave: (content: string) => Promise<boolean>
): LookDocument | { look: null; problem: string } {
  const parsed = useMemo(() => parseLookFile(content), [content])
  const [lastGood, setLastGood] = useState(parsed.ok ? parsed.look : null)
  const [pickedId, setPickedId] = useState<string | null>(null)
  if (parsed.ok && parsed.look !== lastGood) {
    setLastGood(parsed.look)
  }
  const pendingRef = useRef<{ content: string; timer: ReturnType<typeof setTimeout> } | null>(null)
  useEffect(() => () => clearTimeout(pendingRef.current?.timer), [])

  const look = parsed.ok ? parsed.look : lastGood
  const newest = look?.versions.at(-1)
  if (!look || !newest) {
    return { look: null, problem: parsed.ok ? '' : parsed.problem }
  }
  const shown = look.versions.find(({ id }) => id === pickedId) ?? newest
  const saveNow = (): void => {
    const pending = pendingRef.current
    if (pending) {
      clearTimeout(pending.timer)
      pendingRef.current = null
      void onSave(pending.content)
    }
  }
  return {
    look,
    shown,
    isNewest: shown.id === newest.id,
    problem: parsed.ok ? null : parsed.problem,
    // Following the newest by null, not by id, lets the next version appear by itself.
    show: (versionId) => setPickedId(versionId === newest.id ? null : versionId),
    edit: (change) => {
      const next = formatLookFile(editLook(look, shown, change, new Date()))
      setPickedId(null)
      onContentChange(next)
      clearTimeout(pendingRef.current?.timer)
      pendingRef.current = {
        content: next,
        timer: setTimeout(() => {
          pendingRef.current = null
          void onSave(next)
        }, SAVE_DELAY_MS)
      }
    },
    saveNow
  }
}
