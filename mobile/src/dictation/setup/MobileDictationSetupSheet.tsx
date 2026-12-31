import { useCallback, useState } from 'react'
import { HostUpdateNotice } from '../../host-update-notice/HostUpdateNotice'
import { ActivityIndicator, Text, View } from 'react-native'
import { BottomDrawer } from '../../components/bottom-drawer/BottomDrawer'
import { ListGroup, ListRow } from '../../components/list/ListGroup'
import { MobileSwitch } from '../../components/controls/MobileSwitch'
import { SheetHeader } from '../../components/nav-bar/SheetHeader'
import { spacing, type } from '../../theme/mobile-theme'
import { themedStyleSheet, useThemedStyles } from '../../theme/themed-styles'
import { useMobileColors } from '../../theme/use-mobile-color-scheme'
import type { Translate } from '../../i18n/mobile-i18n'
import { useMobileTranslation } from '../../i18n/use-mobile-translation'
import type { RpcClient } from '../../transport/rpc/rpc-client-contract'
import { triggerError, triggerSelection } from '../../platform/haptics/haptics'
import { useDictationSetupPoller } from '../use-dictation-setup-poller'
import { VoiceModelList, type VoiceModelBusyAction } from './VoiceModelList'
import {
  downloadDictationModel,
  DictationHostUpdateError,
  fetchDictationSetup,
  isModelInFlight,
  setDictationConfig,
  type MobileSpeechModel,
  type MobileSpeechSetup
} from '../mobile-dictation-setup'

const POLL_INTERVAL_MS = 1500

type Props = {
  visible: boolean
  client: RpcClient | null
  onClose: () => void
  // Called after the user reaches a ready+enabled state, so the caller can retry.
  onReady?: () => void
}

type SetupError =
  | { message: string }
  | { kind: 'load' | 'download' | 'select' | 'update' }
  /** The computer, or the server it reaches, needs a newer Ceruden for voice setup from a phone. */
  | { kind: 'host-update' }

function setupErrorMessage(
  error: Exclude<SetupError, { kind: 'host-update' }>,
  t: Translate
): string {
  if ('message' in error) {
    return error.message
  }
  switch (error.kind) {
    case 'load':
      return t('components.dictationSetupSheet.loadFailed', 'Couldn’t load voice models')
    case 'download':
      return t('components.dictationSetupSheet.downloadFailed', 'Download failed')
    case 'select':
      return t('components.dictationSetupSheet.selectFailed', 'Couldn’t select model')
    case 'update':
      return t('components.dictationSetupSheet.updateFailed', 'Couldn’t save that change')
  }
}

// Configure paired computer’s dictation/model from phone; poll while download is in flight.
export function MobileDictationSetupSheet({ visible, client, onClose, onReady }: Props) {
  const colors = useMobileColors()
  const styles = useThemedStyles(stylesSheet)
  const t = useMobileTranslation()
  const [setup, setSetup] = useState<MobileSpeechSetup | null>(null)
  const [error, setError] = useState<SetupError | null>(null)
  const [busy, setBusy] = useState<VoiceModelBusyAction | null>(null)
  const refresh = useCallback(async (): Promise<boolean | undefined> => {
    if (!client) {
      return false
    }
    try {
      const next = await fetchDictationSetup(client)
      setSetup(next)
      setError(null)
      return next.models.some(isModelInFlight)
    } catch (err) {
      setError(
        err instanceof DictationHostUpdateError
          ? { kind: 'host-update' }
          : err instanceof Error
            ? { message: err.message }
            : { kind: 'load' }
      )
      return undefined
    }
  }, [client])

  const polling = setup?.models.some(isModelInFlight) ?? false
  const refreshSetup = useDictationSetupPoller({
    visible: visible && client !== null,
    polling,
    refresh,
    intervalMs: POLL_INTERVAL_MS
  })

  const [wasVisible, setWasVisible] = useState(visible)
  if (wasVisible !== visible) {
    setWasVisible(visible)
    if (visible) {
      setError(null)
    }
  }

  const handleDownload = useCallback(
    async (model: MobileSpeechModel) => {
      if (!client) {
        return
      }
      // The download starts on the computer now; its end is shown, not buzzed.
      triggerSelection()
      setBusy({ modelId: model.id, type: 'download' })
      setError(null)
      try {
        await downloadDictationModel(client, model.id)
        await refreshSetup()
      } catch (err) {
        triggerError()
        setError(err instanceof Error ? { message: err.message } : { kind: 'download' })
      } finally {
        setBusy(null)
      }
    },
    [client, refreshSetup]
  )

  const handleUseModel = useCallback(
    async (model: MobileSpeechModel) => {
      if (!client) {
        return
      }
      triggerSelection()
      setBusy({ modelId: model.id, type: 'select' })
      setError(null)
      try {
        const next = await setDictationConfig(client, { enabled: true, modelId: model.id })
        setSetup(next)
        onReady?.()
      } catch (err) {
        triggerError()
        setError(err instanceof Error ? { message: err.message } : { kind: 'select' })
      } finally {
        setBusy(null)
      }
    },
    [client, onReady]
  )

  const handleToggleEnabled = useCallback(
    async (enabled: boolean) => {
      if (!client) {
        return
      }
      setError(null)
      try {
        setSetup(await setDictationConfig(client, { enabled }))
      } catch (err) {
        setError(err instanceof Error ? { message: err.message } : { kind: 'update' })
      }
    },
    [client]
  )

  return (
    <BottomDrawer visible={visible} onClose={onClose}>
      {/* BottomDrawer already scrolls above keyboard; nested capped ScrollView clipped lower controls. */}
      <View>
        <SheetHeader title={t('components.dictationSetupSheet.title', 'Set up voice dictation')} />
        <Text style={styles.subtitle}>
          {t(
            'components.dictationSetupSheet.description',
            'Pick the speech model your computer uses.'
          )}
        </Text>

        {setup === null ? (
          <View style={styles.loading}>
            <ActivityIndicator color={colors.textSecondary} />
          </View>
        ) : (
          <>
            <ListGroup style={styles.enable}>
              <ListRow
                title={t('components.dictationSetupSheet.enabled', 'Dictation enabled')}
                accessory={
                  <MobileSwitch
                    accessibilityLabel={t(
                      'components.dictationSetupSheet.enabled',
                      'Dictation enabled'
                    )}
                    value={setup.enabled === true}
                    onValueChange={(v) => void handleToggleEnabled(v)}
                  />
                }
              />
            </ListGroup>
            {/* Picking a model here turns dictation on, so the list stays live while it is off. */}
            <VoiceModelList
              setup={setup}
              disabled={false}
              busyAction={busy}
              onUseModel={(model) => void handleUseModel(model)}
              onDownload={(model) => void handleDownload(model)}
            />
          </>
        )}
        {error && 'kind' in error && error.kind === 'host-update' ? (
          <HostUpdateNotice
            variant="row"
            feature={t(
              'components.dictationSetupSheet.hostUpdateFeature',
              'Voice dictation needs a newer version.'
            )}
          />
        ) : error ? (
          <Text style={styles.error}>{setupErrorMessage(error, t)}</Text>
        ) : null}
      </View>
    </BottomDrawer>
  )
}

const stylesSheet = themedStyleSheet((colors) => ({
  // Under the centred title, as an action sheet's message.
  subtitle: {
    ...type.footnote,
    color: colors.textSecondary,
    textAlign: 'center',
    paddingHorizontal: spacing.lg,
    marginBottom: spacing.lg
  },
  loading: { paddingVertical: spacing.xl, alignItems: 'center' },
  enable: { marginBottom: spacing.lg },
  error: {
    ...type.footnote,
    color: colors.statusRed,
    paddingHorizontal: spacing.lg,
    marginTop: spacing.md
  }
}))
