import { feedback, spacing, radii } from '../../theme/mobile-theme'
import { themedStyleSheet } from '../../theme/themed-styles'

const ACTION_TARGET = 44
// The action label's line box (15 pt text).
const ACTION_LINE = 20

export const transientToastStylesSheet = themedStyleSheet((colors) => ({
  toast: {
    position: 'absolute',
    bottom: spacing.lg,
    alignSelf: 'center',
    left: 0,
    right: 0,
    // A message longer than one line keeps clear of the screen edges.
    paddingHorizontal: spacing.lg,
    alignItems: 'center'
  },
  toastText: {
    backgroundColor: colors.textPrimary,
    color: colors.bgBase,
    fontSize: 15,
    lineHeight: 20,
    fontWeight: '500',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderRadius: radii.surface,
    overflow: 'hidden'
  },
  withAction: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  // A long message wraps beside its action; the action keeps its width and is never pushed off.
  message: { flexShrink: 1, color: colors.bgBase, fontSize: 15, lineHeight: 20, fontWeight: '500' },
  // A 44 pt target that doesn't grow the toast: the page ignores hitSlop, so it is real padding.
  actionPress: {
    flexShrink: 0,
    minHeight: ACTION_TARGET,
    justifyContent: 'center',
    paddingHorizontal: spacing.sm,
    marginVertical: -(ACTION_TARGET - ACTION_LINE) / 2,
    marginHorizontal: -spacing.sm
  },
  action: { color: colors.bgBase, fontSize: 15, fontWeight: '700' },
  actionPressed: { opacity: feedback.pressedOpacity }
}))
