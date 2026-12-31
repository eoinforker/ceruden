import type { ReactNode } from 'react'
import { Text, useWindowDimensions, View } from 'react-native'
import type { BotMascotId } from '../../../src/shared/bot-avatar'
import { BotScene } from '../bots/BotScene'
import { BotFigure } from '../bots/BotStage'
import { useMobileTranslation } from '../i18n/use-mobile-translation'
import { spacing, type } from '../theme/mobile-theme'
import { themedStyleSheet, useThemedStyles } from '../theme/themed-styles'

const PATTERN_SIZE = 760

/** The picture over a setup question: a creature in its colours, with a sample of the answer above it. */
export function OnboardingScene(props: { bot: BotMascotId; color: string; children: ReactNode }) {
  const { height } = useWindowDimensions()
  const avatar = { kind: 'mascot', id: props.bot, color: props.color } as const
  const sceneHeight = Math.min(340, Math.max(236, height * 0.4))
  return (
    <View
      style={{ width: '100%', maxWidth: 420, marginBottom: spacing.xl }}
      aria-hidden
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      pointerEvents="none"
    >
      <BotScene
        avatar={avatar}
        patternSize={PATTERN_SIZE}
        patternStyle={{ bottom: 0, alignSelf: 'center' }}
        style={{ height: sceneHeight, borderRadius: 28, padding: spacing.lg, alignItems: 'center' }}
      >
        <BotFigure
          avatar={avatar}
          size={sceneHeight * 0.58}
          style={{ position: 'absolute', bottom: 0 }}
        />
        {props.children}
      </BotScene>
    </View>
  )
}

/** What a session looks like as a chat. */
export function SessionViewOnboardingPreview() {
  const t = useMobileTranslation()
  const styles = useThemedStyles(stylesSheet)
  return (
    <OnboardingScene bot="H1" color="#f8cfa8">
      <View style={[styles.bubble, styles.theirs]}>
        <Text style={styles.words} maxFontSizeMultiplier={1.2}>
          {t(
            'onboarding.sessionViewPreview.agent',
            'The checkout fix is in and every test passes. Open a pull request?'
          )}
        </Text>
      </View>
      <View style={[styles.bubble, styles.mine]}>
        <Text style={[styles.words, styles.myWords]} maxFontSizeMultiplier={1.2}>
          {t('onboarding.sessionViewPreview.reply', 'Yes, go ahead')}
        </Text>
      </View>
    </OnboardingScene>
  )
}

const stylesSheet = themedStyleSheet((colors) => ({
  bubble: {
    maxWidth: '82%',
    borderRadius: 20,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md
  },
  theirs: { alignSelf: 'flex-start', backgroundColor: colors.sheetGroup },
  mine: { alignSelf: 'flex-end', marginTop: spacing.sm, backgroundColor: colors.surfaceBright },
  words: { ...type.chatRow, color: colors.textPrimary },
  myWords: { color: colors.bgBase }
}))
