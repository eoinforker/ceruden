import { Clipboard, ScanQrCode, Settings } from 'lucide-react-native'
import { useRouter } from 'expo-router'
import { StatusBar } from 'expo-status-bar'
import { useState } from 'react'
import { Linking, Pressable, ScrollView, Text, useWindowDimensions, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { CerudenLogo } from '../components/icons/CerudenLogo'
import { SheetPrimaryButton } from '../components/sheets/SheetPrimaryButton'
import { SheetSecondaryButton } from '../components/sheets/SheetSecondaryButton'
import { TextInputModal } from '../components/sheets/TextInputModal'
import { useMobileTranslation } from '../i18n/use-mobile-translation'
import { spacing, type, pressedStyle } from '../theme/mobile-theme'
import { themedStyleSheet, useThemedStyles } from '../theme/themed-styles'
import { MobileWelcomeBots } from './MobileWelcomeBots'
import { MobileHomeAppMoveBanner } from './MobileHomeAppMoveBanner'

const SITE = 'ceruden.com'
/** On the bots' own colours, which stay light in the dark theme. */
const INK = '#112448'
const BAR_HEIGHT = 54

/** The whole phone until a computer is paired: what the app is for, and the two ways to pair one. */
export function MobileHomeWelcome(props: {
  onScanCode: () => void
  onPasteCode: (code: string) => void
}) {
  const t = useMobileTranslation()
  const router = useRouter()
  const styles = useThemedStyles(stylesSheet)
  const insets = useSafeAreaInsets()
  const { width, height } = useWindowDimensions()
  const wide = width > height && width >= 640
  const [pasting, setPasting] = useState(false)
  const buttons = (
    <>
      <SheetPrimaryButton
        icon={ScanQrCode}
        label={t('app.pairScan.scanCode', 'Scan code')}
        onPress={props.onScanCode}
      />
      <SheetSecondaryButton
        icon={Clipboard}
        label={t('app.pairScan.pasteCode', 'Paste code')}
        onPress={() => setPasting(true)}
      />
    </>
  )
  return (
    <View style={styles.page}>
      <StatusBar style="dark" />
      {/* Scrolls because large text can be taller than the phone. */}
      <ScrollView
        style={styles.fill}
        contentContainerStyle={[styles.scroll, wide && styles.wideScroll]}
        bounces={false}
      >
        <View style={[styles.bots, wide && styles.wideBots]}>
          <MobileWelcomeBots topInset={insets.top + BAR_HEIGHT} />
          <View style={[styles.bar, { top: insets.top, left: insets.left }]}>
            <CerudenLogo size={30} color={INK} />
            <Pressable
              style={({ pressed }) => pressed && pressedStyle}
              accessibilityRole="button"
              accessibilityLabel={t('common.settings', 'Settings')}
              hitSlop={12}
              onPress={() => router.push('/settings')}
            >
              <Settings size={22} color={INK} strokeWidth={2} />
            </Pressable>
          </View>
        </View>
        <View
          style={[
            styles.content,
            wide && styles.wideContent,
            wide && { paddingBottom: insets.bottom + spacing.lg }
          ]}
        >
          <MobileHomeAppMoveBanner />
          <Text style={styles.title} accessibilityRole="header">
            {t('home.welcome.title', 'Your agents, within reach')}
          </Text>
          <Text style={styles.body}>
            {t(
              'home.welcome.body',
              'See what they’re working on, answer their questions and approve changes from your phone.'
            )}
          </Text>
          <View style={styles.steps}>
            <Text style={styles.step}>
              {t(
                'home.welcome.openOnComputer',
                'On your computer, open Ceruden, then Settings → Mobile. Scan the code you see there.'
              )}
            </Text>
            <Pressable
              style={({ pressed }) => pressed && pressedStyle}
              accessibilityRole="link"
              hitSlop={10}
              onPress={() => void Linking.openURL(`https://${SITE}`).catch(() => {})}
            >
              <Text style={styles.link}>
                {t('home.welcome.getDesktop', 'No desktop app yet? Get it at {{site}}', {
                  site: SITE
                })}
              </Text>
            </Pressable>
          </View>
          {wide ? buttons : null}
        </View>
      </ScrollView>
      {wide ? null : (
        <View style={[styles.foot, { paddingBottom: insets.bottom + spacing.lg }]}>{buttons}</View>
      )}
      <TextInputModal
        visible={pasting}
        title={t('app.pairScan.pasteCodeTitle', 'Paste pairing code')}
        message={t(
          'app.pairScan.pasteCodeMessage',
          'Copy the code shown under the QR on your computer.'
        )}
        placeholder={t(
          'app.pairScan.pasteCodePlaceholder',
          'ceruden://pair?code=... or paste the code'
        )}
        onSubmit={(code) => {
          setPasting(false)
          props.onPasteCode(code)
        }}
        onCancel={() => setPasting(false)}
      />
    </View>
  )
}

const stylesSheet = themedStyleSheet((colors) => ({
  page: { flex: 1, backgroundColor: colors.groupedPage },
  title: { ...type.homeTabTitle, color: colors.textPrimary },
  fill: { flex: 1 },
  scroll: { flexGrow: 1 },
  wideScroll: { flexDirection: 'row' },
  bots: { flex: 1, minHeight: 220 },
  wideBots: { minHeight: 0 },
  bar: {
    position: 'absolute',
    right: 0,
    height: BAR_HEIGHT,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.xl
  },
  content: {
    width: '100%',
    maxWidth: 520,
    alignSelf: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.md
  },
  foot: {
    width: '100%',
    maxWidth: 520,
    alignSelf: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.sm
  },
  wideContent: { flex: 1, justifyContent: 'center', paddingTop: spacing.lg },
  body: { ...type.body, color: colors.textSecondary },
  steps: { gap: spacing.sm, marginBottom: spacing.sm },
  step: { ...type.body, color: colors.textPrimary },
  link: { ...type.body, color: colors.accentBlue }
}))
