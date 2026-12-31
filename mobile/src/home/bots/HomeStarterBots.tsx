import { memo } from 'react'
import { Image, Pressable, ScrollView, Text, View, type ImageSourcePropType } from 'react-native'
import { botTemplateWord } from '../../../../src/shared/bots/bot-template-text'
import { botTemplate, type BotTemplate } from '../../../../src/shared/bots/bot-templates'
import { BotPatternLayer, botSceneColors } from '../../bots/BotScene'
import { pressFeedbackStyle } from '../../components/controls/press-feedback'
import { MotionView } from '../../components/motion/css-transition'
import { useMobileTranslation } from '../../i18n/use-mobile-translation'
import { useReduceMotion } from '../../platform/accessibility/use-reduced-motion'
import { radii, spacing, type } from '../../theme/mobile-theme'
import { themedStyleSheet, useThemedStyles } from '../../theme/themed-styles'
import { MobileHomeSectionHeading } from '../MobileHomeSectionHeading'
import { STARTER_BOTS } from '../MobileWelcomeBots'
import type { HomeBotRow } from './home-bot-rows'

const CARD_WIDTH = 164
const SCENE_HEIGHT = 148
const BOT_SIZE = 132
const PATTERN_SIZE = 550
const ENOUGH_BOTS = 3

/** Starter bots for someone with few or none: a tap opens New bot already filled in. */
export const HomeStarterBots = memo(function HomeStarterBots(props: {
  rows: readonly HomeBotRow[]
  first: boolean
  onPick: (templateId: string) => void
}) {
  const t = useMobileTranslation()
  const styles = useThemedStyles(stylesSheet)
  if (props.rows.length >= ENOUGH_BOTS) {
    return null
  }
  const taken = new Set(props.rows.map((row) => (row.kind === 'bot' ? row.bot.avatar : null)))
  const starters = STARTER_BOTS.flatMap(({ id, picture }) => {
    const template = botTemplate(id)
    return template && !taken.has(`mascot:${template.mascot}`) ? [{ template, picture }] : []
  })
  return (
    <>
      <MobileHomeSectionHeading
        title={
          props.rows.length === 0
            ? t('home.starters.first', 'Pick your first bot')
            : t('home.starters.more', 'Add a bot')
        }
        first={props.first}
      />
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        decelerationRate="fast"
        snapToInterval={CARD_WIDTH + spacing.md}
        style={styles.rail}
        contentContainerStyle={styles.cards}
      >
        {starters.map(({ template, picture }) => (
          <StarterCard
            key={template.id}
            template={template}
            picture={picture}
            onPick={props.onPick}
          />
        ))}
      </ScrollView>
    </>
  )
})

function StarterCard({
  template,
  picture,
  onPick
}: {
  template: BotTemplate
  picture: ImageSourcePropType
  onPick: (templateId: string) => void
}) {
  const t = useMobileTranslation()
  const styles = useThemedStyles(stylesSheet)
  const reduceMotion = useReduceMotion()
  const name = botTemplateWord(template, 'name', t)
  const line = botTemplateWord(template, 'line', t)
  const { fill } = botSceneColors({ kind: 'mascot', id: template.mascot, color: template.color })
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${name}, ${line}`}
      onPress={() => onPick(template.id)}
    >
      {({ pressed }) => (
        <MotionView
          style={[styles.card, pressFeedbackStyle('surface', pressed, { fill, reduceMotion })]}
        >
          <View style={[styles.scene, { backgroundColor: fill }]}>
            <BotPatternLayer
              templateId={template.id}
              size={PATTERN_SIZE}
              style={{ bottom: 0, left: (CARD_WIDTH - PATTERN_SIZE) / 2 }}
            />
            <Image source={picture} style={styles.bot} accessible={false} />
          </View>
          <View style={styles.words}>
            <Text style={styles.name} numberOfLines={1}>
              {name}
            </Text>
            <Text style={styles.line} numberOfLines={2}>
              {line}
            </Text>
          </View>
        </MotionView>
      )}
    </Pressable>
  )
}

const stylesSheet = themedStyleSheet((colors) => ({
  rail: { marginHorizontal: -spacing.lg },
  cards: { gap: spacing.md, paddingHorizontal: spacing.lg },
  card: {
    width: CARD_WIDTH,
    flex: 1,
    borderRadius: radii.surface,
    overflow: 'hidden',
    backgroundColor: colors.sheetGroup
  },
  scene: {
    height: SCENE_HEIGHT,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'flex-end'
  },
  bot: { width: BOT_SIZE, height: BOT_SIZE },
  words: { padding: spacing.md, gap: spacing.xxs },
  name: { ...type.rowTitle, fontWeight: '600', color: colors.textPrimary },
  line: { ...type.footnote, color: colors.textSecondary }
}))
