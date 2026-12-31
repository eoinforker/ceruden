import type { ReactNode } from 'react'
import { View, type StyleProp, type ViewStyle } from 'react-native'
import { themedStyleSheet, useThemedStyles } from '../theme/themed-styles'
import { HOME_ROW_TEXT_INSET, homeListStylesSheet } from './home-list-styles'

/** One row's slice of a virtualized list's card: its corners, and the hairline over its top edge. */
export function HomeListCell(props: {
  first: boolean
  last: boolean
  /** Where the hairline starts: at the row's text. */
  inset?: number
  /** False for a row that nests under the one above. */
  divided?: boolean
  style?: StyleProp<ViewStyle>
  children: ReactNode
}) {
  const homeListStyles = useThemedStyles(homeListStylesSheet)
  const styles = useThemedStyles(stylesSheet)
  const divided = props.divided !== false && !props.first
  return (
    <View
      style={[
        homeListStyles.virtualGroupCell,
        props.first && homeListStyles.virtualGroupFirst,
        props.last && homeListStyles.virtualGroupLast,
        props.style
      ]}
    >
      {props.children}
      {divided ? (
        <View
          pointerEvents="none"
          style={[
            homeListStyles.separator,
            styles.line,
            { marginLeft: props.inset ?? HOME_ROW_TEXT_INSET }
          ]}
        />
      ) : null}
    </View>
  )
}

const stylesSheet = themedStyleSheet(() => ({
  // Takes no height: a half-pixel line between opaque rows vanishes under the next one.
  line: { position: 'absolute', top: 0, left: 0, right: 0 }
}))
