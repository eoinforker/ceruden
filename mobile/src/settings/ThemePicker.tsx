import { Check } from 'lucide-react-native'
import { Pressable, Text, useWindowDimensions, View } from 'react-native'
import { SectionHeader } from '../components/list/ListGroup'
import { paletteForScheme, pressedStyle, radii, spacing, type } from '../theme/mobile-theme'
import type { MobileAppearancePreference } from '../theme/mobile-appearance'
import { themedStyleSheet, useThemedStyles } from '../theme/themed-styles'
import { useMobileColors } from '../theme/use-mobile-color-scheme'
import { SettingsNote } from './settings-screen-frame'

const PREVIEW_HEIGHT = 104

/** Each theme as a small picture of the app in it, so you pick by look rather than by name. */
export function ThemePicker(props: {
  title: string
  footer: string
  options: readonly { value: MobileAppearancePreference; label: string }[]
  selected: MobileAppearancePreference
  onSelect: (value: MobileAppearancePreference) => void
}) {
  const styles = useThemedStyles(stylesSheet)
  const colors = useMobileColors()
  // Large text gets two to a row, so no name is cut.
  const roomy = useWindowDimensions().fontScale > 1.3
  return (
    <View>
      <SectionHeader title={props.title} first />
      <View style={styles.tiles} accessibilityRole="radiogroup">
        {props.options.map(({ value, label }) => {
          const selected = value === props.selected
          return (
            <Pressable
              key={value}
              accessibilityRole="radio"
              accessibilityLabel={label}
              accessibilityState={{ checked: selected }}
              onPress={() => props.onSelect(value)}
              style={({ pressed }) => [
                styles.tile,
                roomy && styles.tileRoomy,
                pressed && pressedStyle
              ]}
            >
              <View style={[styles.ring, selected && styles.ringSelected]}>
                <View style={styles.preview}>
                  {value === 'system' ? (
                    <>
                      <ThemePreview scheme="light" />
                      <ThemePreview scheme="dark" />
                    </>
                  ) : (
                    <ThemePreview scheme={value} />
                  )}
                </View>
                {selected ? (
                  <View style={styles.check}>
                    <Check size={13} color={colors.bgBase} strokeWidth={3} />
                  </View>
                ) : null}
              </View>
              <Text style={[styles.label, selected && styles.labelSelected]} numberOfLines={1}>
                {label}
              </Text>
            </Pressable>
          )
        })}
      </View>
      <SettingsNote>{props.footer}</SettingsNote>
    </View>
  )
}

function ThemePreview({ scheme }: { scheme: 'light' | 'dark' | 'hazel' }) {
  const styles = useThemedStyles(stylesSheet)
  const palette = paletteForScheme(scheme)
  const line = (width: `${number}%`, color: string, opacity = 1) => (
    <View style={[styles.line, { width, backgroundColor: color, opacity }]} />
  )
  return (
    <View style={[styles.page, { backgroundColor: palette.groupedPage }]}>
      {line('56%', palette.textPrimary)}
      <View style={[styles.card, { backgroundColor: palette.sheetGroup }]}>
        {line('80%', palette.textPrimary, 0.8)}
        {line('55%', palette.textPrimary, 0.35)}
      </View>
      <View style={[styles.button, { backgroundColor: palette.surfaceBright }]} />
    </View>
  )
}

const stylesSheet = themedStyleSheet((colors) => ({
  tiles: { flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -spacing.xs },
  tile: { width: '25%', paddingHorizontal: spacing.xs, gap: spacing.sm },
  tileRoomy: { width: '50%', marginBottom: spacing.md },
  ring: {
    padding: 3,
    borderRadius: radii.surface,
    borderWidth: 2,
    borderColor: 'transparent'
  },
  ringSelected: { borderColor: colors.accentBlue },
  preview: {
    height: PREVIEW_HEIGHT,
    flexDirection: 'row',
    borderRadius: radii.surface - 5,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    overflow: 'hidden'
  },
  page: { flex: 1, padding: spacing.sm, gap: spacing.sm },
  card: { flex: 1, borderRadius: 8, padding: 6, gap: 5 },
  line: { height: 5, borderRadius: radii.pill },
  button: { height: 12, borderRadius: radii.pill },
  check: {
    position: 'absolute',
    right: -4,
    top: -4,
    width: 22,
    height: 22,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.accentBlue
  },
  label: { ...type.footnote, textAlign: 'center', color: colors.textSecondary },
  labelSelected: { fontWeight: '600', color: colors.textPrimary }
}))
