import { useState } from 'react'
import type { GlobalSettings } from '../../../../../shared/settings/global-settings-types'
import {
  ownBackgroundUrl,
  readOwnBackground,
  type OwnBackground,
  type OwnBackgroundFailure
} from '../../../../../shared/appearance/own-background'
import { useMountedRef } from '@/hooks/useMountedRef'
import { useReduceVisualEffects } from '@/hooks/theme/use-reduce-visual-effects'
import { useTranslate, type Translate } from '@/i18n/use-translate'
import { Button } from '../../ui/button'
import { Slider } from '../../ui/slider'
import { SettingsRow } from '../form-controls/SettingsFormControls'
import { SearchableSetting } from '../section-layout/SearchableSetting'
import { getOwnBackgroundEntries } from './appearance-own-background-search'
import { chooseOwnBackground } from './choose-own-background'

const FIRST_OPACITY = 0.7
const MIN_SHOWN = 5
const MAX_SHOWN = 90

type OwnBackgroundSettingProps = {
  settings: GlobalSettings
  updateSettings: (updates: Partial<GlobalSettings>) => void
  forceVisible?: boolean
}

function failureText(failure: OwnBackgroundFailure, t: Translate): string {
  return failure === 'tooLarge'
    ? t(
        'settings.appearance.ownBackground.tooLarge',
        'That file is too big. Pictures can be up to 60 MB and videos up to 200 MB.'
      )
    : t(
        'settings.appearance.ownBackground.unreadable',
        'Ceruden can’t show that file. Try a JPG, a PNG or an H.264 MP4.'
      )
}

function BackgroundThumbnail({ background }: { background: OwnBackground }): React.JSX.Element {
  const url = ownBackgroundUrl(background.fileName)
  const className = 'h-9 w-16 shrink-0 rounded-md border border-border object-cover'
  return background.kind === 'image' ? (
    <img src={url} alt="" className={className} />
  ) : (
    <video src={url} muted playsInline preload="metadata" aria-hidden className={className} />
  )
}

function ShowThroughSlider({
  opacity,
  onCommit
}: {
  opacity: number
  onCommit: (opacity: number) => void
}): React.JSX.Element {
  const t = useTranslate()
  const [draft, setDraft] = useState<number | null>(null)
  const shown = draft ?? Math.round((1 - opacity) * 100)
  return (
    <div className="flex w-52 items-center gap-3">
      <Slider
        value={[shown]}
        min={MIN_SHOWN}
        max={MAX_SHOWN}
        step={5}
        thumbLabels={[t('settings.appearance.ownBackground.strength', 'How much shows through')]}
        thumbValueLabels={[`${shown}%`]}
        onValueChange={([value]) => setDraft(value ?? null)}
        onValueCommit={([value]) => {
          setDraft(null)
          if (value !== undefined) {
            onCommit((100 - value) / 100)
          }
        }}
      />
      <span className="w-9 text-right text-xs tabular-nums text-muted-foreground">{shown}%</span>
    </div>
  )
}

export function OwnBackgroundSetting({
  settings,
  updateSettings,
  forceVisible
}: OwnBackgroundSettingProps): React.JSX.Element | null {
  const t = useTranslate()
  const mounted = useMountedRef()
  const reduceEffects = useReduceVisualEffects(settings.reduceVisualEffects)
  const [choosing, setChoosing] = useState(false)
  const [failure, setFailure] = useState<OwnBackgroundFailure | null>(null)
  const entry = getOwnBackgroundEntries()[0]
  if (!entry) {
    return null
  }
  const background = readOwnBackground(settings.ownBackground)
  const opacity = settings.terminalBackgroundOpacity ?? 1

  const choose = async (): Promise<void> => {
    setChoosing(true)
    setFailure(null)
    try {
      const choice = await chooseOwnBackground()
      if (choice && 'failed' in choice) {
        setFailure(choice.failed)
      } else if (choice) {
        updateSettings({
          ownBackground: { ...choice, opacityBefore: background?.opacityBefore ?? opacity },
          ...(opacity >= 1 ? { terminalBackgroundOpacity: FIRST_OPACITY } : {})
        })
        if (background) {
          void window.api.ownBackground.discard(background.fileName)
        }
      }
    } catch {
      setFailure('unreadable')
    }
    if (mounted.current) {
      setChoosing(false)
    }
  }

  const remove = (current: OwnBackground): void => {
    setFailure(null)
    updateSettings({
      ownBackground: null,
      terminalBackgroundOpacity: current.opacityBefore ?? opacity
    })
    void window.api.ownBackground.discard(current.fileName)
  }

  return (
    <SearchableSetting
      title={entry.title}
      description={entry.description}
      keywords={entry.keywords}
      forceVisible={forceVisible}
    >
      <SettingsRow
        label={entry.title}
        description={
          background && reduceEffects
            ? t(
                'settings.appearance.ownBackground.reduced',
                'Hidden while Reduce visual effects is on.'
              )
            : entry.description
        }
        note={
          failure ? (
            <p role="alert" className="text-xs text-destructive">
              {failureText(failure, t)}
            </p>
          ) : null
        }
        control={
          <div className="flex items-center gap-2">
            {background ? <BackgroundThumbnail background={background} /> : null}
            <Button variant="outline" size="sm" disabled={choosing} onClick={() => void choose()}>
              {background
                ? t('settings.appearance.ownBackground.change', 'Change')
                : t('settings.appearance.ownBackground.choose', 'Choose a file')}
            </Button>
            {background ? (
              <Button
                variant="ghost"
                size="sm"
                disabled={choosing}
                onClick={() => remove(background)}
              >
                {t('settings.appearance.ownBackground.remove', 'Remove')}
              </Button>
            ) : null}
          </div>
        }
      />
      {background && !reduceEffects ? (
        <SettingsRow
          label={t('settings.appearance.ownBackground.strength', 'How much shows through')}
          description={t(
            'settings.appearance.ownBackground.strengthDescription',
            'Chats stay easier to read, so less shows behind them than behind terminals.'
          )}
          control={
            <ShowThroughSlider
              opacity={opacity}
              onCommit={(next) => updateSettings({ terminalBackgroundOpacity: next })}
            />
          }
        />
      ) : null}
    </SearchableSetting>
  )
}
