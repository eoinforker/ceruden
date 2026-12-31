import { useMemo, useState } from 'react'

/** Folded thread groups, kept while the list itself is unmounted. */
export function useThreadGroupCollapse(): {
  collapsedGroupKeys: ReadonlySet<string>
  onToggleGroupCollapse: (groupKey: string) => void
} {
  const [collapsedGroupKeys, setCollapsedGroupKeys] = useState<ReadonlySet<string>>(() => new Set())
  return useMemo(
    () => ({
      collapsedGroupKeys,
      onToggleGroupCollapse: (groupKey: string) =>
        setCollapsedGroupKeys((prev) => {
          const next = new Set(prev)
          if (next.has(groupKey)) {
            next.delete(groupKey)
          } else {
            next.add(groupKey)
          }
          return next
        })
    }),
    [collapsedGroupKeys]
  )
}
