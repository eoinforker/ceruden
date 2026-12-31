import { ShortcutKeyCombo } from '../../ui/ShortcutKeyCombo'
import type { ShortcutKeyComboDetails } from '@/lib/keyboard/useShortcutLabel'
import logo from '../../../../../../resources/logo.svg'
import { useTranslate } from '@/i18n/use-translate'

export type LandingShortcutItem = {
  id: string
  shortcut: ShortcutKeyComboDetails
  action: string
}

export function LandingBrand(): React.JSX.Element {
  const t = useTranslate()
  return (
    <>
      <div className="brand-tile flex size-20 items-center justify-center rounded-2xl">
        <img
          src={logo}
          alt={t('auto.components.Landing.520304a067', 'Ceruden logo')}
          className="size-12"
        />
      </div>
      <h1 className="text-4xl font-bold text-foreground tracking-tight">
        {t('auto.components.Landing.6ca6ff404e', 'Ceruden')}
      </h1>
    </>
  )
}

export function LandingShortcutList({
  shortcuts
}: {
  shortcuts: readonly LandingShortcutItem[]
}): React.JSX.Element {
  return (
    <div className="mt-6 w-full max-w-xs space-y-2">
      {shortcuts.map((shortcut) => (
        <div key={shortcut.id} className="grid grid-cols-[1fr_auto] items-center gap-3">
          <span className="text-sm text-muted-foreground">{shortcut.action}</span>
          <ShortcutKeyCombo
            keys={shortcut.shortcut.keys}
            doubleTap={shortcut.shortcut.doubleTap}
            separatorClassName="mx-0.5 text-[10px] text-muted-foreground"
          />
        </div>
      ))}
    </div>
  )
}
