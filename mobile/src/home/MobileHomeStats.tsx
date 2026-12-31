import { Text, View } from 'react-native'
import { BotScene, botSceneColors } from '../bots/BotScene'
import { BotFigure } from '../bots/BotStage'
import { intlLocaleFor } from '../i18n/ui-intl-locale'
import { useMobileTranslation, useMobileUiLocale } from '../i18n/use-mobile-translation'
import { formatHomeAgentTime, type HomeStatsSummary } from '../stats/home-stats-total'
import { spacing, type } from '../theme/mobile-theme'
import { themedStyleSheet, useThemedStyles } from '../theme/themed-styles'

const BOT_SIZE = 132
const PATTERN_SIZE = 560
const AVATAR = { kind: 'mascot', id: 'A1', color: '#c9b8e8' } as const

/** What every paired computer has done so far: agent time large, the other totals under it. */
export function MobileHomeStats({ stats }: { stats: HomeStatsSummary }) {
  const t = useMobileTranslation()
  const styles = useThemedStyles(stylesSheet)
  const locale = intlLocaleFor(useMobileUiLocale())
  const ink = botSceneColors(AVATAR)
  const time = formatHomeAgentTime(stats.totalAgentTimeMs, t)
  const totals = [
    {
      key: 'agents',
      value: stats.totalAgentsSpawned.toLocaleString(locale),
      label: t('home.stats.agentsSpawned', 'Agents started')
    },
    {
      key: 'prs',
      value: stats.totalPRsCreated.toLocaleString(locale),
      label: t('home.stats.prsCreated', 'PRs created')
    }
  ]
  const timeLabel = t('home.stats.agentTime', 'Agent time')
  return (
    <BotScene
      avatar={AVATAR}
      patternSize={PATTERN_SIZE}
      patternStyle={{ bottom: 0, right: (BOT_SIZE - PATTERN_SIZE) / 2 }}
      style={styles.card}
    >
      <BotFigure avatar={AVATAR} size={BOT_SIZE} style={styles.bot} />
      <View accessible accessibilityLabel={`${timeLabel}, ${time}`} style={styles.lead}>
        <Text style={[styles.label, { color: ink.quiet }]}>{timeLabel}</Text>
        <Text
          style={[styles.time, { color: ink.text }]}
          numberOfLines={1}
          adjustsFontSizeToFit
          maxFontSizeMultiplier={1.4}
        >
          {time}
        </Text>
      </View>
      <View style={styles.totals}>
        {totals.map((total) => (
          <View
            key={total.key}
            accessible
            accessibilityLabel={`${total.label}, ${total.value}`}
            style={styles.total}
          >
            <Text style={[styles.value, { color: ink.text }]} numberOfLines={1}>
              {total.value}
            </Text>
            <Text style={[styles.label, { color: ink.quiet }]}>{total.label}</Text>
          </View>
        ))}
      </View>
    </BotScene>
  )
}

const stylesSheet = themedStyleSheet(() => ({
  card: {
    minHeight: 176,
    marginTop: spacing.sm,
    padding: spacing.xl,
    borderRadius: 28,
    justifyContent: 'space-between',
    gap: spacing.lg
  },
  bot: { position: 'absolute', right: spacing.xs, bottom: 0 },
  lead: { paddingRight: spacing.xxl },
  time: { fontSize: 40, lineHeight: 46, fontWeight: '700', letterSpacing: -1 },
  totals: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    columnGap: spacing.lg,
    rowGap: spacing.sm,
    paddingRight: BOT_SIZE - spacing.xl
  },
  total: { flexShrink: 1 },
  value: { fontSize: 20, lineHeight: 25, fontWeight: '700', fontVariant: ['tabular-nums'] },
  label: { ...type.footnote }
}))
