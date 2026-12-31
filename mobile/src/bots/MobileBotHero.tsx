import { Text, View } from 'react-native'
import { spacing, type } from '../theme/mobile-theme'
import { themedStyleSheet, useThemedStyles } from '../theme/themed-styles'
import { BotStage } from './BotStage'
import type { MobileBotAvatarSource } from './host-bot-row-facts'

const STAGE_HEIGHT = 184

/** Who a new chat is with: the bot standing in its own colour and pattern, then its name. */
export function MobileBotHero({
  avatar,
  name,
  subtitle,
  fontScale = 1
}: {
  avatar: MobileBotAvatarSource
  name: string
  subtitle?: string
  fontScale?: number
}) {
  const styles = useThemedStyles(stylesSheet)
  return (
    <View
      style={styles.hero}
      accessible
      accessibilityLabel={[name, subtitle].filter(Boolean).join(', ')}
    >
      <BotStage avatar={avatar} height={STAGE_HEIGHT} />
      <Text style={[styles.name, { fontSize: 24 * fontScale, lineHeight: 30 * fontScale }]}>
        {name}
      </Text>
      {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
    </View>
  )
}

const stylesSheet = themedStyleSheet((colors) => ({
  hero: { paddingBottom: spacing.xl },
  name: {
    marginTop: spacing.lg,
    fontWeight: '700',
    textAlign: 'center',
    color: colors.textPrimary
  },
  subtitle: {
    ...type.rowSubtitle,
    marginTop: spacing.xxs,
    textAlign: 'center',
    color: colors.textSecondary
  }
}))
