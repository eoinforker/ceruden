import { ChevronDown, ChevronRight, GitBranch } from 'lucide-react-native'
import { Pressable, Text } from 'react-native'
import { useMobileTranslation } from '../../i18n/use-mobile-translation'
import { useThemedStyles } from '../../theme/themed-styles'
import { useMobileColors } from '../../theme/use-mobile-color-scheme'
import { worktreeListRowStylesSheet } from './worktree-list-row-styles'

// Grows the 20 pt pill to a 44 pt target without pushing the row apart.
const HIT_SLOP = { top: 12, bottom: 12, left: 8, right: 8 } as const

/** A workspace row's "2 children": folds the workspaces under it. */
export function WorktreeLineageToggle(props: {
  count: number
  collapsed: boolean
  onPress: () => void
}) {
  const colors = useMobileColors()
  const styles = useThemedStyles(worktreeListRowStylesSheet)
  const t = useMobileTranslation()
  const { count } = props
  const Chevron = props.collapsed ? ChevronRight : ChevronDown
  return (
    <Pressable
      style={({ pressed }) => [styles.lineageToggle, pressed && styles.lineageTogglePressed]}
      hitSlop={HIT_SLOP}
      onPress={(event) => {
        event.stopPropagation()
        props.onPress()
      }}
    >
      <GitBranch size={12} color={colors.textSecondary} />
      <Text style={styles.lineageToggleText}>
        {count === 1
          ? t('components.worktreeListRow.children_one', '{{count}} child', { count })
          : t('components.worktreeListRow.children_other', '{{count}} children', { count })}
      </Text>
      <Chevron size={12} color={colors.textSecondary} />
    </Pressable>
  )
}
