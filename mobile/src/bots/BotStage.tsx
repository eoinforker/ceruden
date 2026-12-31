import { Image, View, type ViewStyle } from 'react-native'
import { isDarkBotAvatarColor } from '../../../src/shared/bots/bot-avatar-color'
import { BotScene, botSceneColors } from './BotScene'
import type { MobileBotAvatarSource } from './host-bot-row-facts'
import { MobileBotAvatar } from './MobileBotAvatar'
import { mobileBotMascotRimAsset } from './mobile-bot-mascot-assets'
import { mobileBotMascotLargeAsset } from './mobile-bot-mascot-large-assets'

const PATTERN_SIZE = 660

/** The creature itself, large, with its light rim where its own colour is dark. */
export function BotFigure({
  avatar,
  size,
  style
}: {
  avatar: Extract<MobileBotAvatarSource, { kind: 'mascot' }>
  size: number
  style?: ViewStyle
}) {
  const layer = { width: size, height: size }
  return (
    <View style={[layer, style]} pointerEvents="none">
      {isDarkBotAvatarColor(botSceneColors(avatar).fill) ? (
        <Image
          source={mobileBotMascotRimAsset(avatar.id)}
          style={[layer, { position: 'absolute' }]}
          accessible={false}
        />
      ) : null}
      <Image source={mobileBotMascotLargeAsset(avatar.id)} style={layer} accessible={false} />
    </View>
  )
}

/** The bot standing in its own colour and pattern, at the top of a page. */
export function BotStage({
  avatar,
  height,
  width
}: {
  avatar: MobileBotAvatarSource
  height: number
  /** Left out, it fills the page. */
  width?: number
}) {
  return (
    <BotScene
      avatar={avatar}
      patternSize={PATTERN_SIZE}
      patternStyle={{ bottom: 0, alignSelf: 'center' }}
      style={{
        height,
        width,
        borderRadius: 28,
        alignItems: 'center',
        justifyContent: avatar.kind === 'mascot' ? 'flex-end' : 'center'
      }}
    >
      {avatar.kind === 'mascot' ? (
        <BotFigure avatar={avatar} size={height - 24} />
      ) : (
        <MobileBotAvatar avatar={avatar} size={Math.round(height * 0.52)} />
      )}
    </BotScene>
  )
}
