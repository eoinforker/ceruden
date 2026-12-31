import { memo } from 'react'
import { Pressable, ScrollView, Text, View } from 'react-native'
import { BotScene, botSceneColors } from '../../bots/BotScene'
import { MobileBotAvatar } from '../../bots/MobileBotAvatar'
import { mobileBotAvatarSource } from '../../bots/host-bot-row-facts'
import { BotFigure } from '../../bots/BotStage'
import { pressFeedbackStyle } from '../../components/controls/press-feedback'
import { MotionView } from '../../components/motion/css-transition'
import { useMobileTranslation } from '../../i18n/use-mobile-translation'
import { useReduceMotion } from '../../platform/accessibility/use-reduced-motion'
import { radii, spacing, type } from '../../theme/mobile-theme'
import { themedStyleSheet, useThemedStyles } from '../../theme/themed-styles'
import type { HomeBotRow } from './home-bot-rows'

export type AskingBotRow = Extract<HomeBotRow, { kind: 'bot' }>

const CARD_HEIGHT = 176
const BOT_SIZE = 136
const PATTERN_SIZE = 560
// The next card's edge shows, so more than one reads as a row to swipe.
const PEEK = 28

/** The bots waiting on you, each on a card of its own colour and pattern. */
export const HomeNeedsYouCards = memo(function HomeNeedsYouCards(props: {
  rows: readonly AskingBotRow[]
  width: number
  onOpen: (row: HomeBotRow) => void
}) {
  const styles = useThemedStyles(stylesSheet)
  const many = props.rows.length > 1
  const width = many ? props.width - PEEK : props.width
  return (
    <ScrollView
      horizontal
      scrollEnabled={many}
      showsHorizontalScrollIndicator={false}
      decelerationRate="fast"
      snapToInterval={width + spacing.md}
      style={styles.rail}
      contentContainerStyle={styles.cards}
    >
      {props.rows.map((row) => (
        <NeedsYouCard key={row.key} row={row} width={width} onOpen={props.onOpen} />
      ))}
    </ScrollView>
  )
})

function NeedsYouCard({
  row,
  width,
  onOpen
}: {
  row: AskingBotRow
  width: number
  onOpen: (row: HomeBotRow) => void
}) {
  const t = useMobileTranslation()
  const styles = useThemedStyles(stylesSheet)
  const reduceMotion = useReduceMotion()
  const avatar = mobileBotAvatarSource(row.bot, row.computerKey)
  const ink = botSceneColors(avatar)
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[row.title, row.preview].filter(Boolean).join(', ')}
      onPress={() => onOpen(row)}
    >
      {({ pressed }) => (
        <MotionView
          style={pressFeedbackStyle('surface', pressed, { fill: ink.fill, reduceMotion })}
        >
          <BotScene
            avatar={avatar}
            patternSize={PATTERN_SIZE}
            patternStyle={{ bottom: 0, right: (BOT_SIZE - PATTERN_SIZE) / 2 }}
            style={{ ...styles.card, width }}
          >
            {avatar.kind === 'mascot' ? (
              <BotFigure avatar={avatar} size={BOT_SIZE} style={styles.bot} />
            ) : (
              <View style={styles.picture}>
                <MobileBotAvatar avatar={avatar} size={88} />
              </View>
            )}
            <View style={styles.words}>
              <Text style={[styles.name, { color: ink.text }]} numberOfLines={1}>
                {row.title}
              </Text>
              <Text style={[styles.line, { color: ink.quiet }]} numberOfLines={3}>
                {row.preview}
              </Text>
            </View>
            <View style={[styles.button, { backgroundColor: ink.button }]}>
              <Text style={[styles.buttonText, { color: ink.onButton }]}>
                {t('home.needsYou.answer', 'Answer')}
              </Text>
            </View>
          </BotScene>
        </MotionView>
      )}
    </Pressable>
  )
}

const stylesSheet = themedStyleSheet(() => ({
  rail: { marginHorizontal: -spacing.lg, overflow: 'visible' },
  cards: { gap: spacing.md, paddingHorizontal: spacing.lg },
  card: {
    minHeight: CARD_HEIGHT,
    borderRadius: radii.surface,
    padding: spacing.lg,
    justifyContent: 'space-between',
    gap: spacing.md
  },
  bot: { position: 'absolute', right: 0, bottom: 0 },
  picture: { position: 'absolute', right: spacing.lg, bottom: spacing.lg },
  words: { gap: spacing.xs, paddingRight: BOT_SIZE - spacing.xxl },
  name: { ...type.rowTitle, fontSize: 20, lineHeight: 26, fontWeight: '600' },
  line: { ...type.rowSubtitle },
  button: {
    alignSelf: 'flex-start',
    minHeight: 36,
    paddingHorizontal: spacing.lg,
    borderRadius: radii.pill,
    justifyContent: 'center'
  },
  buttonText: { ...type.rowSubtitle, fontWeight: '600' }
}))
