import { View } from 'react-native'
import type { MobileBotAvatarSource } from '../bots/host-bot-row-facts'
import { MobileBotAvatar } from '../bots/MobileBotAvatar'
import { MobileAgentIcon } from '../components/icons/MobileAgentIcon'
import { spacing } from '../theme/mobile-theme'
import { themedStyleSheet, useThemedStyles } from '../theme/themed-styles'
import { AgentSpinner, type AgentSpinnerStatus } from './presentation/AgentSpinner'

export const AGENT_ROW_PICTURE = 44
const WORKER_PICTURE = 32
/** Where a session row's words start, and its hairline with them. */
export const AGENT_ROW_TEXT_INSET = spacing.lg + AGENT_ROW_PICTURE + spacing.md

/** Who works in a session: its bot, or its agent's logo on a tile, with the state at the corner. */
export function AgentRowPicture(props: {
  bot: MobileBotAvatarSource | null
  agentType: string | null | undefined
  status: AgentSpinnerStatus | null
  worker: boolean
  visibilityKey?: string
}) {
  const styles = useThemedStyles(stylesSheet)
  const size = props.worker ? WORKER_PICTURE : AGENT_ROW_PICTURE
  const quiet = props.status === null || props.status === 'done' || props.status === 'active'
  return (
    <View style={styles.slot}>
      <View style={{ width: size, height: size }}>
        {props.bot ? (
          <MobileBotAvatar avatar={props.bot} size={size} />
        ) : (
          <View style={[styles.tile, { width: size, height: size, borderRadius: size / 4 }]}>
            <MobileAgentIcon agentId={props.agentType ?? 'blank'} size={Math.round(size * 0.52)} />
          </View>
        )}
        {quiet ? null : (
          <View style={styles.status}>
            <AgentSpinner status={props.status} visibilityKey={props.visibilityKey} />
          </View>
        )}
      </View>
    </View>
  )
}

const stylesSheet = themedStyleSheet((colors) => ({
  slot: {
    width: AGENT_ROW_PICTURE,
    paddingTop: spacing.md,
    paddingBottom: spacing.md,
    alignItems: 'center'
  },
  tile: { alignItems: 'center', justifyContent: 'center', backgroundColor: colors.translucentFill },
  status: {
    position: 'absolute',
    right: -5,
    bottom: -5,
    borderRadius: 12,
    padding: 1,
    backgroundColor: colors.sheetGroup
  }
}))
