import { radii, spacing, type } from '../../../theme/mobile-theme'
import { themedStyleSheet } from '../../../theme/themed-styles'
import { LIST_ROW_PADDING } from '../../../components/list/ListGroup'

export const newWorktreeFormStylesSheet = themedStyleSheet((colors) => ({
  // About the loaded form's height, so the sheet slides up once instead of growing when projects arrive.
  formPlaceholder: {
    minHeight: 440
  },
  // A field's own label, set like a SectionHeader so it lines up with the field's text.
  fieldLabel: {
    ...type.sectionHeader,
    color: colors.textSecondary,
    paddingHorizontal: LIST_ROW_PADDING,
    marginBottom: spacing.xsm
  },
  options: {
    gap: spacing.lg,
    paddingTop: spacing.xs,
    paddingBottom: spacing.xs
  },
  repoDot: {
    width: 8,
    height: 8,
    borderRadius: radii.pill
  },
  disabled: {
    opacity: 0.55
  },
  // The SSH notice sits between the Where group and Start from, labelled like a section.
  field: {
    marginTop: spacing.lg
  },
  label: {
    ...type.sectionHeader,
    color: colors.textSecondary,
    paddingHorizontal: LIST_ROW_PADDING,
    marginBottom: spacing.xsm
  },
  sshBox: {
    backgroundColor: colors.sheetGroup,
    borderRadius: radii.surface,
    paddingHorizontal: LIST_ROW_PADDING,
    paddingVertical: spacing.md,
    gap: spacing.xs
  },
  sshRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md
  },
  sshDot: {
    width: 8,
    height: 8,
    borderRadius: radii.pill
  },
  sshDotConnected: {
    backgroundColor: colors.statusGreen
  },
  sshDotProgress: {
    backgroundColor: colors.statusAmber
  },
  sshDotDisconnected: {
    backgroundColor: colors.statusRed
  },
  sshCopy: {
    flex: 1,
    minWidth: 0
  },
  sshTitle: {
    ...type.rowTitle,
    color: colors.textPrimary,
    fontWeight: '500'
  },
  sshSubtitle: {
    ...type.rowSubtitle,
    color: colors.textSecondary,
    marginTop: spacing.xxs
  },
  sshConnectButton: {
    minHeight: 44,
    justifyContent: 'center',
    borderRadius: radii.pill,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    paddingHorizontal: spacing.md
  },
  sshConnectText: {
    color: colors.textPrimary,
    ...type.buttonCompact
  },
  errorInline: {
    ...type.footnote,
    color: colors.statusRed
  },
  notice: {
    ...type.footnote,
    color: colors.statusAmberText,
    paddingHorizontal: LIST_ROW_PADDING,
    marginTop: spacing.sm
  },
  error: {
    ...type.footnote,
    color: colors.statusRed,
    paddingHorizontal: LIST_ROW_PADDING,
    marginTop: spacing.lg
  },
  footer: {
    marginTop: spacing.xl
  },
  setupHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: LIST_ROW_PADDING,
    marginBottom: spacing.xsm
  },
  setupLabel: {
    ...type.sectionHeader,
    color: colors.textSecondary
  },
  setupSource: {
    ...type.footnote,
    color: colors.textMuted
  }
}))
