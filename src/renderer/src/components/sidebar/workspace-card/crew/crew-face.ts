import { useAppStoreKey } from '@/store/use-app-store-keys'
import { getWorktreeHostIdentity } from '../../../../../../shared/worktree/host-qualified-identity'
import { WORKSPACE_GLYPHS, type WorkspaceGlyphId } from './workspace-glyph-art'
import type { Worktree } from '../../../../../../shared/worktree/types'

const isGlyphId = (id: string): id is WorkspaceGlyphId => Object.hasOwn(WORKSPACE_GLYPHS, id)
const CREW_FACES = Object.keys(WORKSPACE_GLYPHS).filter(isGlyphId)

const HEX_COLOR = /^#[0-9a-f]{6}$/i

/** The same identity always lands on the same one of `count` choices. */
export function steadyIndex(identity: string, count: number): number {
  let hash = 2166136261
  for (let index = 0; index < identity.length; index += 1) {
    hash = Math.imul(hash ^ identity.charCodeAt(index), 16777619)
  }
  // FNV's low bits barely move between ids that differ only in their tail.
  hash ^= hash >>> 15
  return (hash >>> 0) % count
}

/** The same work keeps the same face on every launch. */
export function crewFaceFor(identity: string): WorkspaceGlyphId {
  return CREW_FACES[steadyIndex(identity, CREW_FACES.length)]
}

type CrewWorktree = Pick<Worktree, 'id' | 'hostId' | 'repoId' | 'createdAt'>

/** Oldest first, each takes its own face or the next one free, so new work never moves old faces. */
export function crewFacesFor(worktrees: readonly CrewWorktree[]): Map<string, WorkspaceGlyphId> {
  const faces = new Map<string, WorkspaceGlyphId>()
  const taken = new Set<number>()
  const oldestFirst = worktrees.toSorted(
    (a, b) => (a.createdAt ?? 0) - (b.createdAt ?? 0) || (a.id < b.id ? -1 : 1)
  )
  for (const worktree of oldestFirst) {
    const identity = getWorktreeHostIdentity(worktree)
    let index = steadyIndex(identity, CREW_FACES.length)
    if (taken.size === CREW_FACES.length) {
      taken.clear()
    }
    while (taken.has(index)) {
      index = (index + 1) % CREW_FACES.length
    }
    taken.add(index)
    faces.set(identity, CREW_FACES[index])
  }
  return faces
}

const facesByProject = new WeakMap<readonly CrewWorktree[], Map<string, WorkspaceGlyphId>>()

export function useCrewFace(worktree: CrewWorktree | null): WorkspaceGlyphId {
  return useAppStoreKey('worktreesByRepo', (byRepo) => {
    const identity = worktree ? getWorktreeHostIdentity(worktree) : ''
    const project = worktree ? byRepo[worktree.repoId] : undefined
    if (!project) {
      return crewFaceFor(identity)
    }
    let faces = facesByProject.get(project)
    if (!faces) {
      faces = crewFacesFor(project)
      facesByProject.set(project, faces)
    }
    return faces.get(identity) ?? crewFaceFor(identity)
  })
}

/** Project colors may be CSS names; the tile only reads hex. */
export function crewTileColor(projectColor: string | null | undefined): string | null {
  return projectColor && HEX_COLOR.test(projectColor) ? projectColor.toLowerCase() : null
}
