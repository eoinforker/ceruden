import { useEffect, useRef, useState } from 'react'
import { useMountedRef } from '@/hooks/useMountedRef'
import { createNonSecureContextUuid } from '../../../../../shared/identifiers/non-secure-context-uuid'
import type { DesignRecipe } from '../../../../../shared/studio/design/design-recipe'
import {
  deleteDesign,
  listDesigns,
  OPEN_DESIGN_ID,
  saveDesign,
  type SavedDesign
} from './design-library'

const AUTOSAVE_DELAY_MS = 400

/** Saved designs, plus the board as it was left, so closing it loses nothing. */
export function useDesignLibrary(
  recipe: DesignRecipe,
  open: (recipe: DesignRecipe) => void,
  onFirstUse: () => void
): {
  saved: SavedDesign[]
  save: () => Promise<boolean>
  remove: (id: string) => Promise<boolean>
} {
  const [saved, setSaved] = useState<SavedDesign[]>([])
  const [loaded, setLoaded] = useState(false)
  const mountedRef = useMountedRef()
  const startRef = useRef({ open, onFirstUse })

  useEffect(() => {
    let current = true
    void listDesigns()
      .catch((): SavedDesign[] => [])
      .then((designs) => {
        if (!current) {
          return
        }
        const last = designs.find(({ id }) => id === OPEN_DESIGN_ID)
        if (last) {
          startRef.current.open(last.recipe)
        } else {
          startRef.current.onFirstUse()
        }
        setSaved(
          designs
            .filter(({ id }) => id !== OPEN_DESIGN_ID)
            .toSorted((a, b) => b.savedAt - a.savedAt)
        )
        setLoaded(true)
      })
    return () => {
      current = false
    }
  }, [])

  useEffect(() => {
    if (!loaded) {
      return
    }
    const timer = setTimeout(() => {
      void saveDesign({ id: OPEN_DESIGN_ID, recipe, savedAt: Date.now() }).catch(() => {})
    }, AUTOSAVE_DELAY_MS)
    return () => clearTimeout(timer)
  }, [loaded, recipe])

  return {
    saved,
    save: async () => {
      const design = { id: createNonSecureContextUuid(), recipe, savedAt: Date.now() }
      setSaved((prev) => [design, ...prev])
      try {
        await saveDesign(design)
        return true
      } catch {
        if (mountedRef.current) {
          setSaved((prev) => prev.filter((item) => item.id !== design.id))
        }
        return false
      }
    },
    remove: async (id) => {
      const removed = saved.find((design) => design.id === id)
      setSaved((prev) => prev.filter((design) => design.id !== id))
      try {
        await deleteDesign(id)
        return true
      } catch {
        if (removed && mountedRef.current) {
          setSaved((prev) =>
            prev.some((design) => design.id === removed.id)
              ? prev
              : [removed, ...prev].toSorted((a, b) => b.savedAt - a.savedAt)
          )
        }
        return false
      }
    }
  }
}
