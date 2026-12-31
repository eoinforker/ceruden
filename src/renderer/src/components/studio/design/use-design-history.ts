import { useState } from 'react'
import type { DesignRecipe } from '../../../../../shared/studio/design/design-recipe'

const STEPS_KEPT = 60

type History = { past: DesignRecipe[]; now: DesignRecipe; future: DesignRecipe[]; field: string }

export type DesignHistory = {
  recipe: DesignRecipe
  canUndo: boolean
  canRedo: boolean
  /** Edits to one field in a row undo as one step. */
  edit: (patch: Partial<DesignRecipe>) => void
  replace: (recipe: DesignRecipe) => void
  undo: () => void
  redo: () => void
}

export function useDesignHistory(initial: DesignRecipe): DesignHistory {
  const [history, setHistory] = useState<History>({ past: [], now: initial, future: [], field: '' })
  const commit = (next: (now: DesignRecipe) => DesignRecipe, field: string): void =>
    setHistory(({ past, now, field: last }) => ({
      past: field !== '' && field === last ? past : [...past, now].slice(-STEPS_KEPT),
      now: next(now),
      future: [],
      field
    }))
  return {
    recipe: history.now,
    canUndo: history.past.length > 0,
    canRedo: history.future.length > 0,
    edit: (patch) => commit((now) => ({ ...now, ...patch }), Object.keys(patch).join()),
    replace: (recipe) => commit(() => recipe, ''),
    undo: () =>
      setHistory((state) => {
        const now = state.past.at(-1)
        return now
          ? { past: state.past.slice(0, -1), now, future: [state.now, ...state.future], field: '' }
          : state
      }),
    redo: () =>
      setHistory((state) => {
        const [now, ...future] = state.future
        return now ? { past: [...state.past, state.now], now, future, field: '' } : state
      })
  }
}
