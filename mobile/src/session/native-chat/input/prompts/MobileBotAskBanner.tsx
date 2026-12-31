import { useContext } from 'react'
import { Text, View } from 'react-native'
import { BotScene, botSceneColors } from '../../../../bots/BotScene'
import { BotFigure } from '../../../../bots/BotStage'
import { MobileBotAvatar } from '../../../../bots/MobileBotAvatar'
import { useMobileTranslation } from '../../../../i18n/use-mobile-translation'
import { useKeyboardOcclusion } from '../../../../platform/keyboard/keyboard-occlusion'
import { spacing, type } from '../../../../theme/mobile-theme'
import {
  MobileNativeChatBotIdentityContext,
  type MobileNativeChatBotIdentity
} from '../../mobile-native-chat-bot-identity'
import { MobileNativeChatPromptCardHeaderContext } from './MobileNativeChatPromptCardTitle'

type AskKind = 'approval' | 'question'

const HEIGHT = 88
const BOT_SIZE = 92
const PATTERN_SIZE = 420

/** Which bot is asking, across the top of its card; gone while typing, when the answer needs the room. */
export function MobileBotAskBanner({ kind }: { kind: AskKind }) {
  const bot = useContext(MobileNativeChatBotIdentityContext)
  const header = useContext(MobileNativeChatPromptCardHeaderContext)
  // A group room's card already names its asker.
  return bot?.botId && !header?.asker ? <Banner bot={bot} kind={kind} /> : null
}

function Banner({ bot, kind }: { bot: MobileNativeChatBotIdentity; kind: AskKind }) {
  const t = useMobileTranslation()
  const typing = useKeyboardOcclusion() > 0
  const { avatar, name } = bot
  if (typing) {
    return null
  }
  const ink = botSceneColors(avatar)
  return (
    <BotScene
      avatar={avatar}
      patternSize={PATTERN_SIZE}
      patternStyle={{ bottom: 0, right: (BOT_SIZE - PATTERN_SIZE) / 2 + spacing.lg }}
      style={{ height: HEIGHT, justifyContent: 'center', paddingHorizontal: spacing.lg }}
    >
      {avatar.kind === 'mascot' ? (
        <BotFigure
          avatar={avatar}
          size={BOT_SIZE}
          style={{ position: 'absolute', right: spacing.lg, bottom: -spacing.xs }}
        />
      ) : (
        <View style={{ position: 'absolute', right: spacing.lg }}>
          <MobileBotAvatar avatar={avatar} size={52} />
        </View>
      )}
      <View style={{ paddingRight: BOT_SIZE + spacing.lg }}>
        <Text style={[type.rowTitle, { fontWeight: '600', color: ink.text }]} numberOfLines={1}>
          {name}
        </Text>
        <Text style={[type.rowSubtitle, { color: ink.quiet }]} numberOfLines={1}>
          {kind === 'approval'
            ? t('chat.botAsk.approval', 'Needs your OK')
            : t('chat.botAsk.question', 'Has a question for you')}
        </Text>
      </View>
    </BotScene>
  )
}
