import { View } from 'react-native'
import { MobileAgentIcon } from '../components/icons/MobileAgentIcon'
import { radii } from '../theme/mobile-theme'
import { themedStyleSheet, useThemedStyles } from '../theme/themed-styles'

export const AUTOMATION_TILE_SIZE = 40

/** The agent an automation runs, leading its row; faded while the automation is paused. */
export function AutomationAgentTile({ agentId, paused }: { agentId: string; paused: boolean }) {
  const styles = useThemedStyles(stylesSheet)
  return (
    <View style={[styles.tile, paused && styles.paused]}>
      <MobileAgentIcon agentId={agentId} size={22} />
    </View>
  )
}

const stylesSheet = themedStyleSheet((colors) => ({
  tile: {
    width: AUTOMATION_TILE_SIZE,
    height: AUTOMATION_TILE_SIZE,
    borderRadius: radii.tile,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.translucentFill
  },
  paused: { opacity: 0.5 }
}))
