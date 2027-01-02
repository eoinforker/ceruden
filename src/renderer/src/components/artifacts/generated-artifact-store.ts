import { useSyncExternalStore } from 'react'
import type { VisualArtifactItem } from './visual-artifact-model'
export {
  buildLocalWorkspaceArtifacts,
  type LocalWorkspaceArtifactAction,
  type LocalWorkspaceArtifactEntry
} from './local-workspace-artifacts'

const MAX_GENERATED_ARTIFACTS = 60
const EMPTY_GENERATED_ARTIFACTS: readonly VisualArtifactItem[] = Object.freeze([])

let items: readonly VisualArtifactItem[] = EMPTY_GENERATED_ARTIFACTS
const listeners = new Set<() => void>()

function emit(): void {
  for (const listener of listeners) {
    listener()
  }
}

export function readGeneratedArtifacts(): readonly VisualArtifactItem[] {
  return items
}

/** Register or update a generated HTML/SVG/image/chart/markdown/diff artifact for the gallery. */
export function registerGeneratedArtifact(item: VisualArtifactItem): void {
  const withoutExisting = items.filter(
    (existing) => existing.id !== item.id && existing.slug !== item.slug
  )
  items = Object.freeze([item, ...withoutExisting].slice(0, MAX_GENERATED_ARTIFACTS))
  emit()
}

export function removeGeneratedArtifact(idOrSlug: string): void {
  const next = items.filter((existing) => existing.id !== idOrSlug && existing.slug !== idOrSlug)
  if (next.length === items.length) {
    return
  }
  items = next.length === 0 ? EMPTY_GENERATED_ARTIFACTS : Object.freeze(next)
  emit()
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function useGeneratedArtifacts(): readonly VisualArtifactItem[] {
  return useSyncExternalStore(subscribe, readGeneratedArtifacts, () => EMPTY_GENERATED_ARTIFACTS)
}

export function clearGeneratedArtifactsForTests(): void {
  if (items.length === 0) {
    return
  }
  items = EMPTY_GENERATED_ARTIFACTS
  emit()
}
