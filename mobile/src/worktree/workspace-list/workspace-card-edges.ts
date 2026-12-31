import type { Section } from './workspace-list-types'

export type WorkspaceCardEdges = { starts: boolean; ends: boolean; spaced: boolean }

/** Which sections open and close a card: a run of sections without headers shares one. */
export function workspaceCardEdges(
  sections: readonly Section[],
  hasHeader: (section: Section) => boolean
): ReadonlyMap<string, WorkspaceCardEdges> {
  const bare = sections.map((section) => !hasHeader(section))
  return new Map(
    sections.map((section, index) => [
      section.key,
      {
        starts: !(bare[index] && bare[index - 1]),
        ends: !(bare[index] && bare[index + 1]),
        spaced: index > 0 && bare[index] === true && !bare[index - 1]
      }
    ])
  )
}
