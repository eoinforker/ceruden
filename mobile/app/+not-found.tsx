import { View } from 'react-native'
import { useRouter } from 'expo-router'
import { MobileStateView } from '../src/components/feedback/MobileStateView'
import { useMobileTranslation } from '../src/i18n/use-mobile-translation'
import { themedStyleSheet, useThemedStyles } from '../src/theme/themed-styles'

/** A link to a screen this app doesn't have, in place of Expo's developer page. */
export default function NotFoundRoute() {
  const styles = useThemedStyles(stylesSheet)
  const t = useMobileTranslation()
  const router = useRouter()
  return (
    <View style={styles.root}>
      <MobileStateView
        bot="lost"
        title={t('app.notFound.title', 'This link doesn’t go anywhere')}
        message={t('app.notFound.message', 'It may be old, or it may need a newer Ceruden.')}
        action={{
          label: t('app.notFound.home', 'Go to Home'),
          onPress: () => router.replace('/')
        }}
      />
    </View>
  )
}

const stylesSheet = themedStyleSheet((colors) => ({
  root: { flex: 1, backgroundColor: colors.groupedPage }
}))
