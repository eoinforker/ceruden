import { View } from 'react-native'
import { BotScene } from './BotScene'
import { BotFigure } from './BotStage'
import type { MobileBotAvatarSource } from './host-bot-row-facts'
import { MobileBotAvatar } from './MobileBotAvatar'

const HEIGHT = 168
const WIDTH = 300
const FIGURE = 124
const PATTERN_SIZE = 660
const MAX_SHOWN = 3

/** A group's bots standing together, in the first one's colour. */
export function MobileBotGroupStage({
  members
}: {
  members: readonly { id: string; avatar: MobileBotAvatarSource }[]
}) {
  const shown = members.slice(0, MAX_SHOWN)
  const first = shown[0]
  if (!first) {
    return null
  }
  return (
    <BotScene
      avatar={first.avatar}
      patternSize={PATTERN_SIZE}
      patternStyle={{ bottom: 0, alignSelf: 'center' }}
      style={{
        width: WIDTH,
        maxWidth: '100%',
        height: HEIGHT,
        borderRadius: 28,
        flexDirection: 'row',
        justifyContent: 'center',
        alignItems: 'flex-end'
      }}
    >
      {shown.map(({ id, avatar }, index) => (
        <View key={id} style={{ marginLeft: index === 0 ? 0 : -(FIGURE * 0.28) }}>
          {avatar.kind === 'mascot' ? (
            <BotFigure avatar={avatar} size={FIGURE} />
          ) : (
            <View style={{ paddingHorizontal: 24, paddingBottom: 32 }}>
              <MobileBotAvatar avatar={avatar} size={76} />
            </View>
          )}
        </View>
      ))}
    </BotScene>
  )
}
