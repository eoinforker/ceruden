import { radii, spacing, typography } from '../theme/mobile-theme'
import { themedStyleSheet } from '../theme/themed-styles'

export const hostScreenSecondaryStylesSheet = themedStyleSheet((colors) => ({
  list: {
    paddingBottom: spacing.lg
  },
  // A header brings its own space; a card without one needs some under the bar.
  listStartsBare: { paddingTop: spacing.sm },
  optionFirstGap: {
    height: spacing.xs
  },
  optionSectionGap: {
    height: spacing.lg
  },
  optionGroup: {
    marginBottom: spacing.md
  },
  optionSearch: {
    marginBottom: spacing.sm
  },
  optionSegmented: {
    marginBottom: spacing.md
  },
  filterRepoDot: {
    width: 8,
    height: 8,
    borderRadius: radii.pill
  },
  confirmContent: {
    paddingBottom: spacing.lg
  },
  confirmTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: colors.textPrimary
  },
  confirmMessage: {
    fontSize: typography.bodySize,
    color: colors.textSecondary,
    marginTop: spacing.xs,
    lineHeight: 20
  },
  // Desktop's amber loss line, as plain text: what deleting throws away.
  confirmLoss: {
    color: colors.statusAmber
  },
  confirmDetail: {
    fontSize: typography.metaSize,
    color: colors.textMuted,
    marginTop: spacing.xs,
    lineHeight: 16
  },
  confirmButtons: {
    flexDirection: 'row',
    gap: spacing.sm
  },
  confirmBtn: {
    flex: 1,
    minHeight: 48,
    justifyContent: 'center',
    paddingVertical: spacing.sm + 2,
    borderRadius: radii.pill,
    alignItems: 'center'
  },
  confirmBtnCancel: {
    backgroundColor: colors.sheetGroup
  },
  confirmBtnDestructive: {
    backgroundColor: colors.statusRed
  },
  confirmBtnPressed: {
    opacity: 0.7
  },
  confirmBtnCancelText: {
    fontSize: typography.bodySize,
    fontWeight: '600',
    color: colors.textSecondary
  },
  confirmBtnDestructiveText: {
    fontSize: typography.bodySize,
    fontWeight: '600',
    color: '#fff'
  }
}))
