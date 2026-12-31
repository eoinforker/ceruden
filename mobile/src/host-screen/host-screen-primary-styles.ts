import { themedStyleSheet } from '../theme/themed-styles'

export const hostScreenPrimaryStylesSheet = themedStyleSheet((colors) => ({
  container: {
    flex: 1,
    backgroundColor: colors.groupedPage
  },
  topChromeSafeArea: {
    backgroundColor: colors.groupedPage
  },
  hostPlatformText: {
    marginLeft: 16,
    color: colors.textSecondary,
    fontSize: 12,
    lineHeight: 16
  }
}))
