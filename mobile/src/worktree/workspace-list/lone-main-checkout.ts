import type { Section } from './workspace-list-types'

/** A project with nothing but its main checkout: one row named after the project, not a header over "main". */
export function isLoneMainCheckout(section: Section): boolean {
  const only = section.data.length === 1 ? section.data[0].row : null
  return (
    only?.isMainWorktree === true &&
    section.repo != null &&
    (section.count ?? 1) === 1 &&
    !section.pendingCreations?.length &&
    only.displayName === only.branch.replace(/^refs\/heads\//, '')
  )
}
