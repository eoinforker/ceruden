import type { LucideIcon } from 'lucide-react-native'
import { View } from 'react-native'
import type { StateBot } from '../../bots/StateBotScene'
import { MobileStateView } from '../../components/feedback/MobileStateView'
import { CerudenLogo } from '../../components/icons/CerudenLogo'
import { spacing } from '../../theme/mobile-theme'
import { themedStyleSheet, useThemedStyles } from '../../theme/themed-styles'

/** A Home tab with nothing to list: its creature or glyph, a title, a line and one thing to do. */
export function MobileHomeTabEmpty(props: {
  bot?: StateBot
  /** Omitted along with `bot`, the fox itself. */
  icon?: LucideIcon
  title: string
  message?: string
  action?: { label: string; onPress: () => void }
  /** Centres in the space it is given, for a tab with nothing else on it but a foot. */
  centred?: boolean
}) {
  const styles = useThemedStyles(stylesSheet)
  return (
    <View style={props.centred ? styles.centred : styles.top}>
      <MobileStateView
        bot={props.bot}
        icon={props.icon}
        iconElement={<CerudenLogo size={44} />}
        title={props.title}
        message={props.message}
        action={props.action}
      />
    </View>
  )
}

const stylesSheet = themedStyleSheet(() => ({
  centred: { flex: 1 },
  // In a scrolling list the state sits a little below the bar rather than mid-screen.
  top: { marginTop: spacing.xl }
}))
