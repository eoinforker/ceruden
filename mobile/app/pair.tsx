import { useCallback, useEffect, useState } from 'react'
import { ActivityIndicator, Linking, View } from 'react-native'
import { useLocalSearchParams, useRouter } from 'expo-router'
import { MobileStateView } from '../src/components/feedback/MobileStateView'
import { themedStyleSheet, useThemedStyles } from '../src/theme/themed-styles'
import { useMobileColors } from '../src/theme/use-mobile-color-scheme'
import { useMobileTranslation } from '../src/i18n/use-mobile-translation'
import { extractPairingCodeFromUrl } from '../src/pairing/pairing'

export default function PairRedirectScreen() {
  const colors = useMobileColors()
  const styles = useThemedStyles(stylesSheet)
  const t = useMobileTranslation()
  const router = useRouter()
  const params = useLocalSearchParams<{ code?: string }>()
  const [missingCode, setMissingCode] = useState(false)

  const goHome = useCallback(() => {
    router.replace('/')
  }, [router])

  useEffect(() => {
    let disposed = false

    async function redirectToConfirm() {
      const codeParam = Array.isArray(params.code) ? params.code[0] : params.code
      if (codeParam) {
        router.replace({ pathname: '/pair-confirm', params: { code: codeParam } })
        return
      }

      const initialUrl = await Linking.getInitialURL().catch(() => null)
      const code = initialUrl ? extractPairingCodeFromUrl(initialUrl) : null
      if (disposed) {
        return
      }
      if (code) {
        router.replace({ pathname: '/pair-confirm', params: { code } })
        return
      }
      setMissingCode(true)
    }

    void redirectToConfirm()
    return () => {
      disposed = true
    }
  }, [params.code, router])

  return (
    <View style={styles.container}>
      {missingCode ? (
        <MobileStateView
          bot="lost"
          title={t('app.pair.missingCodeTitle', 'This link has no pairing code')}
          message={t(
            'home.welcome.openOnComputer',
            'On your computer, open Ceruden, then Settings → Mobile. Scan the code you see there.'
          )}
          secondaryAction={{ label: t('app.pair.backToHome', 'Back to home'), onPress: goHome }}
          action={{
            label: t('app.pairScan.scanCode', 'Scan code'),
            onPress: () => router.replace('/pair-scan')
          }}
        />
      ) : (
        <ActivityIndicator size="large" color={colors.textSecondary} />
      )}
    </View>
  )
}

const stylesSheet = themedStyleSheet((colors) => ({
  container: { flex: 1, justifyContent: 'center', backgroundColor: colors.groupedPage }
}))
