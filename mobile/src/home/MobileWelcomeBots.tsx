import { useState } from 'react'
import { Image, ScrollView, Text, View, type ImageSourcePropType } from 'react-native'
import { BOT_PATTERN_BOT_WIDTH, BOT_PATTERN_SIZE } from '../../../src/shared/bots/bot-pattern'
import { botTemplateWord } from '../../../src/shared/bots/bot-template-text'
import { botTemplate, type BotTemplate } from '../../../src/shared/bots/bot-templates'
import { BotPatternLayer } from '../bots/BotScene'
import { useMobileTranslation } from '../i18n/use-mobile-translation'
import { spacing, type } from '../theme/mobile-theme'
import { themedStyleSheet, useThemedStyles } from '../theme/themed-styles'

/** Sharper than the avatar set, which is drawn small. */
export const STARTER_BOTS: readonly { id: string; picture: ImageSourcePropType }[] = [
  { id: 'bug-investigation', picture: require('../../assets/welcome/K2.webp') },
  { id: 'pr-review', picture: require('../../assets/welcome/I1.webp') },
  { id: 'design-review', picture: require('../../assets/welcome/F1.webp') },
  { id: 'dependency-updates', picture: require('../../assets/welcome/R3.webp') }
]
const MAX_BOT_WIDTH = 420

/** The starter bots, one to a page, each on its own colour and pattern. */
export function MobileWelcomeBots({ topInset }: { topInset: number }) {
  const t = useMobileTranslation()
  const styles = useThemedStyles(stylesSheet)
  const [size, setSize] = useState({ width: 0, height: 0 })
  const [page, setPage] = useState(0)
  const bots = STARTER_BOTS.flatMap(({ id, picture }) => {
    const template = botTemplate(id)
    return template ? [{ template, picture }] : []
  })
  const current = bots[page]?.template
  return (
    <View style={styles.fill}>
      <View
        style={styles.fill}
        onLayout={({ nativeEvent: { layout } }) =>
          setSize({ width: layout.width, height: layout.height })
        }
      >
        <ScrollView
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          scrollEventThrottle={32}
          onScroll={({ nativeEvent }) => {
            const next = Math.round(nativeEvent.contentOffset.x / Math.max(1, size.width))
            setPage(Math.min(bots.length - 1, Math.max(0, next)))
          }}
        >
          {size.width > 0
            ? bots.map(({ template, picture }) => (
                <WelcomeBot
                  key={template.id}
                  template={template}
                  picture={picture}
                  width={size.width}
                  height={size.height}
                  topInset={topInset}
                />
              ))
            : null}
        </ScrollView>
      </View>
      <View style={styles.caption}>
        <Text style={styles.name} numberOfLines={1}>
          {current ? botTemplateWord(current, 'name', t) : ''}
        </Text>
        <View style={styles.dots} accessible={false}>
          {bots.map(({ template }, index) => (
            <View key={template.id} style={[styles.dot, index === page && styles.activeDot]} />
          ))}
        </View>
      </View>
    </View>
  )
}

function WelcomeBot({
  template,
  picture,
  width,
  height,
  topInset
}: {
  template: BotTemplate
  picture: ImageSourcePropType
  width: number
  height: number
  topInset: number
}) {
  const styles = useThemedStyles(stylesSheet)
  const botWidth = Math.max(0, Math.min(width * 0.86, height - topInset, MAX_BOT_WIDTH))
  const patternSize = (BOT_PATTERN_SIZE * botWidth) / BOT_PATTERN_BOT_WIDTH
  return (
    <View style={[styles.bot, { width, height, backgroundColor: template.color }]}>
      <BotPatternLayer
        templateId={template.id}
        size={patternSize}
        style={{ bottom: 0, left: (width - patternSize) / 2 }}
      />
      <Image source={picture} style={{ width: botWidth, height: botWidth }} accessible={false} />
    </View>
  )
}

const stylesSheet = themedStyleSheet((colors) => ({
  fill: { flex: 1 },
  bot: { overflow: 'hidden', alignItems: 'center', justifyContent: 'flex-end' },
  caption: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.md
  },
  name: { ...type.sectionHeader, flexShrink: 1, color: colors.textSecondary },
  dots: { flexDirection: 'row', gap: 6 },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: colors.textSecondary,
    opacity: 0.3
  },
  activeDot: { width: 18, opacity: 1 }
}))
