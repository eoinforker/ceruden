import type { ReactNode } from 'react'
import { Pressable, View, type PressableProps, type StyleProp, type ViewStyle } from 'react-native'
import { spacing } from '../../../theme/mobile-theme'

/** The key row's height, and a toolbar pill's inside its edge: every key takes touches this tall. */
export const TERMINAL_KEY_TARGET_HEIGHT = 46

type TerminalKeyTargetProps = Omit<PressableProps, 'style' | 'children' | 'hitSlop'> & {
  /** The drawn key, inside the larger target. */
  style: StyleProp<ViewStyle> | ((state: { pressed: boolean }) => StyleProp<ViewStyle>)
  /** Half the gap to each neighbour, so targets meet and never overlap. */
  reach?: number
  /** Overrides `reach` on one side, for keys that touch their neighbour. */
  reachLeft?: number
  reachRight?: number
  children: ReactNode
}

/** A terminal key whose touch box is real layout, because the installed app's page ignores hitSlop. */
export function TerminalKeyTarget({
  style,
  reach = spacing.sm / 2,
  reachLeft = reach,
  reachRight = reach,
  children,
  ...props
}: TerminalKeyTargetProps) {
  return (
    <Pressable
      {...props}
      style={{
        height: TERMINAL_KEY_TARGET_HEIGHT,
        justifyContent: 'center',
        paddingLeft: reachLeft,
        paddingRight: reachRight,
        marginLeft: -reachLeft,
        marginRight: -reachRight
      }}
    >
      {({ pressed }) => (
        <View pointerEvents="none" style={typeof style === 'function' ? style({ pressed }) : style}>
          {children}
        </View>
      )}
    </Pressable>
  )
}
