import { Inbox } from 'lucide-react-native'
import { MobileStateView } from '../components/feedback/MobileStateView'
import { useMobileTranslation } from '../i18n/use-mobile-translation'

/** A group nobody has asked for anything yet, or whose items sit outside the shown scope. */
export function MobileBotGroupItemsEmpty(props: {
  action: { label: string; onPress: () => void } | null
}) {
  const t = useMobileTranslation()
  return (
    <MobileStateView
      icon={Inbox}
      title={t('bots.groups.items.emptyTitle', 'No items from this group yet')}
      message={t(
        'bots.groups.items.emptyDetail',
        'What this group’s bots find or need from you shows up here. Ask them for something to start.'
      )}
      action={props.action}
    />
  )
}
