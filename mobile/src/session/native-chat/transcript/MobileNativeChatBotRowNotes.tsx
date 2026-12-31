import React, { useContext } from 'react'
import { View } from 'react-native'
import { tookOverLabel } from '../../../../../src/shared/native-chat/took-over-notice'
import { useMobileTranslation } from '../../../i18n/use-mobile-translation'
import { MobileBotHero } from '../../../bots/MobileBotHero'
import { MobileNativeChatBotIdentityContext } from '../mobile-native-chat-bot-identity'
import { mobileNativeChatRowId } from './viewport/mobile-native-chat-reading-place'
import { stylesSheet } from './messages/mobile-native-chat-message-styles'
import { MobileNativeChatDivider } from './MobileNativeChatDivider'
import { nativeChatNoticeCopy } from './notices/native-chat-notice-copy'
import { useThemedStyles } from '../../../theme/themed-styles'

/** Ceruden's first turn to a bot it just created, which the owner never typed. */
export function MobileNativeChatBotCreatedRow({
  rowId,
  fontScale
}: {
  rowId: string
  fontScale: number
}): React.JSX.Element {
  const styles = useThemedStyles(stylesSheet)
  const t = useMobileTranslation()
  const bot = useContext(MobileNativeChatBotIdentityContext)
  const created = nativeChatNoticeCopy(t).botCreated
  return (
    <View style={styles.row} testID={mobileNativeChatRowId(rowId)}>
      {bot?.botId ? (
        <MobileBotHero
          avatar={bot.avatar}
          name={bot.name}
          subtitle={created}
          fontScale={fontScale}
        />
      ) : (
        <MobileNativeChatDivider label={created} fontScale={fontScale} />
      )}
    </View>
  )
}

/** Ceruden's turn handing the bot a workspace: a divider naming it; any goal follows as the owner's words. */
export function MobileNativeChatTookOverRow({
  rowId,
  workspace,
  fontScale
}: {
  rowId?: string
  workspace: string
  fontScale: number
}): React.JSX.Element {
  const styles = useThemedStyles(stylesSheet)
  return (
    <View style={styles.row} testID={rowId ? mobileNativeChatRowId(rowId) : undefined}>
      <MobileNativeChatDivider label={tookOverLabel(workspace)} fontScale={fontScale} />
    </View>
  )
}
