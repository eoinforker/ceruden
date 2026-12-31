import type { ReactNode } from 'react'
import { StyleSheet, View, type ViewStyle } from 'react-native'
import Svg, { Path } from 'react-native-svg'
import {
  BOT_PATTERN_VIEW_BOX,
  botPattern,
  botPatternForMascot
} from '../../../src/shared/bots/bot-pattern'
import {
  DEFAULT_BOT_AVATAR_COLOR,
  isDarkBotAvatarColor
} from '../../../src/shared/bots/bot-avatar-color'
import type { MobileBotAvatarSource } from './host-bot-row-facts'

const INK = '#12181e'
const CREAM = '#f4f0e6'

/** A bot's own colour, and the ink that reads on it. The scene keeps its colour in every theme. */
export function botSceneColors(avatar: MobileBotAvatarSource) {
  const fill = (avatar.kind === 'mascot' ? avatar.color : undefined) ?? DEFAULT_BOT_AVATAR_COLOR
  const dark = isDarkBotAvatarColor(fill)
  return {
    fill,
    text: dark ? CREAM : INK,
    quiet: dark ? 'rgba(244, 240, 230, 0.78)' : 'rgba(18, 24, 30, 0.74)',
    button: dark ? CREAM : INK,
    onButton: dark ? INK : CREAM,
    pattern: dark
      ? 'rgba(244, 240, 230, 0.09)'
      : fill === '#ffffff'
        ? 'rgba(18, 24, 30, 0.05)'
        : 'rgba(255, 255, 255, 0.34)'
  }
}

/** The bot's pattern, spreading from where the bot stands. */
export function BotPatternLayer(props: {
  templateId?: string
  mascot?: string
  size: number
  /** Absent, the pattern's own colour, drawn for its template's fill. */
  color?: string
  style: ViewStyle
}) {
  const pattern = props.templateId
    ? botPattern(props.templateId)
    : botPatternForMascot(props.mascot ?? '')
  if (!pattern) {
    return null
  }
  const color = props.color ?? pattern.color
  return (
    <Svg
      width={props.size}
      height={props.size}
      viewBox={BOT_PATTERN_VIEW_BOX}
      style={[styles.pattern, props.style]}
    >
      {pattern.fill ? <Path d={pattern.fill} fill={color} /> : null}
      {pattern.stroke ? (
        <Path
          d={pattern.stroke.d}
          fill="none"
          stroke={color}
          strokeWidth={pattern.stroke.width}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      ) : null}
    </Svg>
  )
}

/** A card in the bot's colour with its pattern behind whatever it holds. */
export function BotScene(props: {
  avatar: MobileBotAvatarSource
  patternSize: number
  patternStyle: ViewStyle
  style: ViewStyle
  children: ReactNode
}) {
  const { fill, pattern } = botSceneColors(props.avatar)
  return (
    <View style={[styles.scene, props.style, { backgroundColor: fill }]}>
      <BotPatternLayer
        mascot={props.avatar.kind === 'mascot' ? props.avatar.id : ''}
        size={props.patternSize}
        color={pattern}
        style={props.patternStyle}
      />
      {props.children}
    </View>
  )
}

const styles = StyleSheet.create({
  pattern: { position: 'absolute' },
  scene: { overflow: 'hidden' }
})
