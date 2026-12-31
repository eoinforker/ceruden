import type { ActivityThreadGroup } from '../threads/activity-thread-types'

/** Status grouping's Done: the one group that starts folded. */
export const FINISHED_GROUP_KEY = 'finished'

type FoldScope = {
  /** A search reaches every thread, so nothing it matched stays folded. */
  searching: boolean
  /** The list was narrowed to unread threads: folding Done would hide what was asked for. */
  unreadOnly: boolean
}

export function activityGroupCanFold(key: string, scope: FoldScope): boolean {
  return !scope.searching && !(scope.unreadOnly && key === FINISHED_GROUP_KEY)
}

/** The groups drawn as a heading alone. `toggled` holds the headings pressed away from how they start. */
export function foldedActivityGroupKeys(
  groups: readonly ActivityThreadGroup[],
  toggled: ReadonlySet<string>,
  scope: FoldScope
): ReadonlySet<string> {
  return new Set(
    groups
      .map((group) => group.key)
      .filter(
        (key) =>
          activityGroupCanFold(key, scope) && (key === FINISHED_GROUP_KEY) !== toggled.has(key)
      )
  )
}

/** Unread threads behind a folded heading, which it must own up to. */
export function unreadInActivityGroup(group: ActivityThreadGroup): number {
  return group.threads.filter((thread) => thread.unread).length
}
