import { Text, type GestureResponderEvent, type StyleProp, type ViewStyle } from 'react-native'
import { Lock } from 'lucide-react-native'
import type { TerminalShortcutModifier } from '../../key-input/terminal-accessory-keys'
import type { StickyModifiers } from '../../key-input/terminal-sticky-modifiers'
import { useMobileTranslation } from '../../../i18n/use-mobile-translation'
import { terminalDockStylesSheet } from './terminal-dock-styles'
import { TerminalKeyTarget } from './TerminalKeyTarget'
import { useThemedStyles } from '../../../theme/themed-styles'
import { useMobileColors } from '../../../theme/use-mobile-color-scheme'

// Shift is on the keyboard itself; ⇧Tab and the rest of the Shift combos sit under ⋯.
const LATCHES: readonly { id: 'ctrl' | 'alt'; label: string }[] = [
  { id: 'ctrl', label: 'Ctrl' },
  { id: 'alt', label: 'Alt' }
]

/**
 * Ctrl and Alt on the key row: a tap holds one for the next key, a double tap locks it. Assistive
 * tech hears which; the phone dock's full-size keys also show a lock, so it never rests on colour.
 */
export function MobileSessionLatchKeys({
  modifiers,
  disabled,
  onPressIn,
  onPress,
  keyStyle,
  labelSize
}: {
  modifiers: StickyModifiers
  disabled: boolean
  onPressIn: () => void
  onPress: (modifier: TerminalShortcutModifier, event: GestureResponderEvent) => void
  /** The phone dock's full-size key, which also draws the lock. */
  keyStyle?: StyleProp<ViewStyle>
  labelSize?: number
}) {
  const styles = useThemedStyles(terminalDockStylesSheet)
  const colors = useMobileColors()
  const t = useMobileTranslation()
  const names: Record<'ctrl' | 'alt', string> = {
    ctrl: t('session.accessoryKeys.control', 'Control'),
    alt: t('session.accessoryKeys.alt', 'Alt')
  }
  const states = {
    once: t('session.accessoryKeys.latchOnce', 'For the next key'),
    locked: t('session.accessoryKeys.latchLocked', 'Locked')
  }
  return LATCHES.map(({ id, label }) => {
    const latch = modifiers[id]
    return (
      <TerminalKeyTarget
        key={id}
        style={({ pressed }) => [
          styles.key,
          styles.keyLatch,
          keyStyle,
          latch === 'once' && styles.keyLatched,
          latch === 'locked' && styles.keyLocked,
          pressed && styles.keyPressed,
          disabled && styles.disabled
        ]}
        disabled={disabled}
        onPressIn={onPressIn}
        onPress={(event) => onPress(id, event)}
        accessibilityRole="button"
        accessibilityLabel={
          keyStyle && latch !== 'off'
            ? t('session.accessoryKeys.latchWithState', '{{key}}, {{state}}', {
                key: names[id],
                state: states[latch]
              })
            : names[id]
        }
        accessibilityState={{ selected: latch !== 'off' }}
        aria-valuetext={!keyStyle && latch !== 'off' ? states[latch] : undefined}
      >
        <Text
          allowFontScaling={labelSize === undefined}
          style={[
            styles.keyText,
            latch === 'locked' && styles.keyTextLocked,
            labelSize === undefined ? null : { fontSize: labelSize }
          ]}
        >
          {label}
        </Text>
        {keyStyle && latch === 'locked' ? (
          <Lock size={12} color={colors.bgBase} strokeWidth={2.4} />
        ) : null}
      </TerminalKeyTarget>
    )
  })
}
