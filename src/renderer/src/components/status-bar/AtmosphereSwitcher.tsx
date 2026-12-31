import { ChevronUp } from 'lucide-react'
import type React from 'react'
import {
  applyAtmosphere,
  applyThemePreference,
  isAtmosphereId,
  ATMOSPHERES,
  QUICK_ATMOSPHERES,
  resolveAtmosphere,
  useSplitSheet,
  type AtmosphereId,
  type AtmosphereTerminalContext
} from '@/app-shell/appearance/atmosphere'
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useDocumentDarkTheme } from '@/hooks/theme/use-document-dark-theme'
import { useSystemPrefersDark } from '@/hooks/theme/use-system-prefers-dark'
import { useTranslate, type Translate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import { useScrollFade } from '@/lib/scroll-fade'
import { appStoreActions } from '@/store/actions'
import { usePluginTerminalThemeStore } from '@/store/plugins/appearance/plugin-themes'
import { useShallow } from '@/store/shallow'
import { useAppStoreFields } from '@/store/use-app-store-keys'

const LIGHT_ATMOSPHERES = ATMOSPHERES.filter((option) => option.base === 'light')
const DARK_ATMOSPHERES = ATMOSPHERES.filter((option) => option.base === 'dark')

const TRIGGER_BUTTON_CLASS =
  'ceruden-atmosphere-trigger inline-flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-full bg-transparent text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring'

function atmosphereLabel(id: AtmosphereId, t: Translate): string {
  switch (id) {
    case 'daylight':
      return t('perient.atmosphere.daylight', 'Daylight')
    case 'night':
      return t('perient.atmosphere.night', 'Night')
    case 'hazel':
      return t('perient.atmosphere.hazel', 'Hazel')
    case 'split':
      return t('perient.atmosphere.split', 'Split')
    case 'north':
      return t('perient.atmosphere.north', 'North')
    case 'wisteria':
      return t('perient.atmosphere.wisteria', 'Wisteria')
    case 'paper':
      return t('perient.atmosphere.paper', 'Paper')
    case 'moss':
      return t('perient.atmosphere.moss', 'Moss')
  }
}

function swatchClass(id: AtmosphereId): string {
  switch (id) {
    case 'daylight':
      return 'ceruden-swatch-daylight'
    case 'night':
      return 'ceruden-swatch-night'
    case 'hazel':
      return 'ceruden-swatch-hazel'
    case 'split':
      return 'ceruden-swatch-split'
    case 'north':
      return 'ceruden-swatch-north'
    case 'wisteria':
      return 'ceruden-swatch-wisteria'
    case 'paper':
      return 'ceruden-swatch-paper'
    case 'moss':
      return 'ceruden-swatch-moss'
  }
}

export function AtmosphereSwitcher(): React.JSX.Element {
  const t = useTranslate()
  const dark = useDocumentDarkTheme()
  const systemPrefersDark = useSystemPrefersDark()
  const menuScrollRef = useScrollFade<HTMLDivElement>()
  const appearance = useAppStoreFields(
    ['settings'],
    useShallow((state) => ({
      theme: state.settings?.theme,
      pluginAppThemeLight: state.settings?.pluginAppThemeLight,
      pluginAppThemeDark: state.settings?.pluginAppThemeDark,
      terminalThemeDark: state.settings?.terminalThemeDark,
      terminalThemeLight: state.settings?.terminalThemeLight,
      terminalPluginPalettes: state.settings?.terminalPluginPalettes,
      pluginSystemEnabled: state.settings?.pluginSystemEnabled,
      disabledPlugins: state.settings?.disabledPlugins,
      terminalColorOverrides: state.settings?.terminalColorOverrides,
      terminalColorOverridesLight: state.settings?.terminalColorOverridesLight
    }))
  )
  const splitSheet = useSplitSheet()
  const active = resolveAtmosphere({
    dark,
    pluginAppThemeLight: appearance.pluginAppThemeLight,
    pluginAppThemeDark: appearance.pluginAppThemeDark,
    splitSheet
  })
  const extendedActive =
    active !== null && !QUICK_ATMOSPHERES.some((item) => item.id === active) ? active : null
  const isSystemTheme = appearance.theme === 'system'
  const moreLabel = t('perient.atmosphere.moreLabel', 'More atmospheres')
  const moreAccessibleLabel = extendedActive
    ? t('perient.atmosphere.moreActiveLabel', '{{name}} · More atmospheres', {
        name: atmosphereLabel(extendedActive, t)
      })
    : moreLabel

  const handleSelect = (id: AtmosphereId): void => {
    const terminalSettings: AtmosphereTerminalContext | null =
      appearance.terminalThemeDark !== undefined && appearance.terminalThemeLight !== undefined
        ? {
            terminalThemeDark: appearance.terminalThemeDark,
            terminalThemeLight: appearance.terminalThemeLight,
            terminalPluginPalettes: appearance.terminalPluginPalettes,
            pluginSystemEnabled: appearance.pluginSystemEnabled,
            disabledPlugins: appearance.disabledPlugins,
            terminalColorOverrides: appearance.terminalColorOverrides,
            terminalColorOverridesLight: appearance.terminalColorOverridesLight
          }
        : null
    const { entries: terminalThemes, loaded: terminalThemesLoaded } =
      usePluginTerminalThemeStore.getState()
    applyAtmosphere(id, appStoreActions.updateSettings, {
      currentTheme: appearance.theme,
      systemPrefersDark,
      terminalSettings,
      terminalThemes,
      terminalThemesLoaded
    })
  }

  return (
    <div
      role="group"
      aria-label={t('perient.atmosphere.groupLabel', 'Workspace atmosphere')}
      data-ceruden-atmosphere-switcher=""
      className="ceruden-atmosphere-bar inline-flex h-6 shrink-0 items-center rounded-full bg-transparent px-0.5 text-muted-foreground"
    >
      {QUICK_ATMOSPHERES.map((atmosphere) => {
        const label = atmosphereLabel(atmosphere.id, t)
        const isActive = active === atmosphere.id
        return (
          <Tooltip key={atmosphere.id}>
            <TooltipTrigger asChild>
              <button
                type="button"
                aria-label={label}
                aria-pressed={isActive}
                data-ceruden-atmosphere={atmosphere.id}
                data-active={isActive ? 'true' : undefined}
                onClick={() => handleSelect(atmosphere.id)}
                className={TRIGGER_BUTTON_CLASS}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    'ceruden-atmosphere-swatch-dot block size-2.5 rounded-full',
                    swatchClass(atmosphere.id)
                  )}
                />
              </button>
            </TooltipTrigger>
            <TooltipContent side="top" sideOffset={6}>
              {label}
            </TooltipContent>
          </Tooltip>
        )
      })}

      <DropdownMenu modal={false}>
        <Tooltip>
          <TooltipTrigger asChild>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                aria-label={moreAccessibleLabel}
                data-ceruden-atmosphere-more=""
                data-active={extendedActive ? 'true' : undefined}
                className={TRIGGER_BUTTON_CLASS}
              >
                {extendedActive ? (
                  <span
                    aria-hidden="true"
                    className={cn(
                      'ceruden-atmosphere-swatch-dot block size-2.5 rounded-full',
                      swatchClass(extendedActive)
                    )}
                  />
                ) : (
                  <ChevronUp className="size-3" aria-hidden="true" />
                )}
              </button>
            </DropdownMenuTrigger>
          </TooltipTrigger>
          <TooltipContent side="top" sideOffset={6}>
            {moreAccessibleLabel}
          </TooltipContent>
        </Tooltip>

        <DropdownMenuContent
          side="top"
          align="end"
          sideOffset={8}
          density="compact"
          data-ceruden-atmosphere-menu=""
        >
          <div
            ref={menuScrollRef}
            data-ceruden-scroll-fade="vertical"
            className="max-h-64 overflow-y-auto scrollbar-sleek"
          >
            <DropdownMenuRadioGroup
              value={active ?? ''}
              onValueChange={(value) => {
                if (isAtmosphereId(value)) {
                  handleSelect(value)
                }
              }}
            >
              <DropdownMenuLabel>{t('perient.atmosphere.lightGroup', 'Light')}</DropdownMenuLabel>
              {LIGHT_ATMOSPHERES.map((atmosphere) => (
                <DropdownMenuRadioItem
                  key={atmosphere.id}
                  value={atmosphere.id}
                  indicator="check"
                  data-ceruden-atmosphere-option={atmosphere.id}
                >
                  <span
                    aria-hidden="true"
                    className={cn('size-2.5 shrink-0 rounded-full', swatchClass(atmosphere.id))}
                  />
                  <span className="truncate">{atmosphereLabel(atmosphere.id, t)}</span>
                </DropdownMenuRadioItem>
              ))}
              <DropdownMenuLabel>{t('perient.atmosphere.darkGroup', 'Dark')}</DropdownMenuLabel>
              {DARK_ATMOSPHERES.map((atmosphere) => (
                <DropdownMenuRadioItem
                  key={atmosphere.id}
                  value={atmosphere.id}
                  indicator="check"
                  data-ceruden-atmosphere-option={atmosphere.id}
                >
                  <span
                    aria-hidden="true"
                    className={cn('size-2.5 shrink-0 rounded-full', swatchClass(atmosphere.id))}
                  />
                  <span className="truncate">{atmosphereLabel(atmosphere.id, t)}</span>
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
          </div>
          <DropdownMenuSeparator />
          <DropdownMenuCheckboxItem
            checked={isSystemTheme}
            data-ceruden-atmosphere-system=""
            onCheckedChange={(checked) => {
              applyThemePreference(
                checked === true ? 'system' : systemPrefersDark ? 'dark' : 'light',
                appStoreActions.updateSettings
              )
            }}
          >
            {t('perient.atmosphere.matchSystem', 'Match system')}
          </DropdownMenuCheckboxItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  )
}
