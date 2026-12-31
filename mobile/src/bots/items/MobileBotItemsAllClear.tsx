// The Items all-clear line, as the desktop's BotItemsAllClear: "Nothing needs you" with a check, muted,
// at a row's height so it reads as a state rather than a section header. The page header already shows
// the bot, so the line carries no picture.
import { Text, View } from 'react-native'
import { CircleCheck } from 'lucide-react-native'
import { MobileStateView } from '../../components/feedback/MobileStateView'
import { LIST_ROW_PADDING } from '../../components/list/ListGroup'
import { useMobileTranslation } from '../../i18n/use-mobile-translation'
import { BotStage } from '../BotStage'
import { mobileBotAvatarSource } from '../host-bot-row-facts'
import type { PhoneBot } from '../host-bots-operations'
import { spacing, typography } from '../../theme/mobile-theme'
import { themedStyleSheet, useThemedStyles } from '../../theme/themed-styles'
import { useMobileColors } from '../../theme/use-mobile-color-scheme'

export function MobileBotItemsAllClear({ groupName }: { groupName?: string } = {}) {
  const colors = useMobileColors()
  const styles = useThemedStyles(stylesSheet)
  const t = useMobileTranslation()
  return (
    <View style={styles.row}>
      <CircleCheck size={15} strokeWidth={2} color={colors.textMuted} />
      <Text style={styles.text}>
        {groupName
          ? t('bots.groups.items.allClearInGroup', 'Nothing needs you in {{group}}', {
              group: groupName
            })
          : t('bots.items.empty.allClear', 'Nothing needs you')}
      </Text>
    </View>
  )
}

/** A group's: none while every member is paused, as on the desktop. */
export function MobileBotGroupItemsAllClear({
  members,
  groupName
}: {
  members: readonly PhoneBot[]
  groupName?: string
}) {
  return members.every((bot) => bot.paused) ? null : (
    <MobileBotItemsAllClear groupName={groupName} />
  )
}

/** A bot with no items yet: the bot itself, and what will show up here. */
export function MobileBotItemsEmpty({ bot, hostKey }: { bot: PhoneBot; hostKey?: string }) {
  const t = useMobileTranslation()
  return (
    <MobileStateView
      iconElement={
        <BotStage avatar={mobileBotAvatarSource(bot, hostKey)} height={144} width={216} />
      }
      title={t('bots.items.empty.title', 'No items yet')}
      message={t(
        'bots.items.empty.body',
        'When {{bot}} takes on something for you, it shows up here with what it is doing and what it needs from you.',
        { bot: bot.name }
      )}
    />
  )
}

const stylesSheet = themedStyleSheet((colors) => ({
  row: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: LIST_ROW_PADDING
  },
  text: { fontSize: typography.bodySize, color: colors.textMuted }
}))
