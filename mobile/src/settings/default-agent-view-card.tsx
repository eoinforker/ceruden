import { View } from 'react-native'
import { MessageSquare, Terminal } from 'lucide-react-native'
import { MobileSegmentedControl } from '../components/controls/MobileSegmentedControl'
import { useMobileTranslation } from '../i18n/use-mobile-translation'
import { useMobileDefaultSessionViewPreference } from '../session/use-mobile-default-session-view-preference'
import { spacing } from '../theme/mobile-theme'
import { SettingsSection } from './settings-screen-frame'
import { themedStyleSheet, useThemedStyles } from '../theme/themed-styles'
import { useMobileColors } from '../theme/use-mobile-color-scheme'

export function DefaultAgentViewCard() {
  const t = useMobileTranslation()
  const styles = useThemedStyles(stylesSheet)
  const colors = useMobileColors()
  const { defaultView, setDefaultView } = useMobileDefaultSessionViewPreference()
  const chat = defaultView === 'chat'
  return (
    <SettingsSection
      title={t('settings.defaultAgentView.title', 'Open agents as')}
      footer={
        chat
          ? t('settings.defaultAgentView.chatDescription', 'Read formatted messages and code.')
          : t('settings.defaultAgentView.tuiDescription', 'Control the agent in the terminal.')
      }
    >
      <View style={styles.card}>
        <MobileSegmentedControl
          fill
          largeTargets
          onSheet
          style={styles.track}
          selected={defaultView}
          onSelect={setDefaultView}
          segments={[
            {
              value: 'chat',
              label: t('settings.defaultAgentView.chat', 'Chat'),
              leading: (
                <MessageSquare size={18} color={chat ? colors.textPrimary : colors.textSecondary} />
              )
            },
            {
              value: 'terminal',
              label: t('settings.defaultAgentView.tui', 'Terminal'),
              leading: (
                <Terminal size={18} color={chat ? colors.textSecondary : colors.textPrimary} />
              )
            }
          ]}
        />
      </View>
    </SettingsSection>
  )
}

const stylesSheet = themedStyleSheet((colors) => ({
  card: { paddingHorizontal: spacing.lg, paddingVertical: spacing.md },
  track: { backgroundColor: colors.bgPanel }
}))
