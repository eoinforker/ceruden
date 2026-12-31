import { ActivityIndicator, Text, View } from 'react-native'
import { LIST_LEADING_SLOT } from '../../components/list/ListRow'
import { spacing, type } from '../../theme/mobile-theme'
import { themedStyleSheet, useThemedStyles } from '../../theme/themed-styles'
import { useMobileColors } from '../../theme/use-mobile-color-scheme'
import type { SectionPendingCreation } from '../../worktree/workspace-list/workspace-list-types'
import { useMobileTranslation } from '../../i18n/use-mobile-translation'

export function HostPendingCreationRow({ creation }: { creation: SectionPendingCreation }) {
  const t = useMobileTranslation()
  const colors = useMobileColors()
  const styles = useThemedStyles(stylesSheet)
  return (
    <View style={styles.row} accessibilityRole="progressbar">
      <View style={styles.indicator}>
        <ActivityIndicator size="small" color={colors.textMuted} />
      </View>
      <View style={styles.main}>
        <Text style={styles.title} numberOfLines={1}>
          {t('hostScreen.hostPendingCreationRow.creatingWorkspace', 'Creating workspace…')}
        </Text>
        {creation.repoName ? (
          <Text style={styles.meta} numberOfLines={1}>
            {creation.repoName}
          </Text>
        ) : null}
      </View>
    </View>
  )
}

const stylesSheet = themedStyleSheet((colors) => ({
  // Match the workspace row’s padding and indicator column so completion does not shift the row.
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: spacing.sm + 2,
    paddingHorizontal: spacing.lg
  },
  indicator: {
    width: LIST_LEADING_SLOT,
    alignItems: 'center',
    marginRight: spacing.md
  },
  main: {
    flex: 1
  },
  title: {
    ...type.rowTitle,
    fontWeight: '500',
    color: colors.textSecondary
  },
  meta: {
    ...type.rowSubtitle,
    marginTop: 2,
    color: colors.textMuted
  }
}))
