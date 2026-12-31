import { ShieldAlert, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import { secretKindLabel, type PastedSecretKind } from '../pasted-secret-guard'

export type NativeChatSecretGuardView = {
  readonly kinds: readonly PastedSecretKind[]
  readonly onRedact: () => void
  readonly onKeep: () => void
}

export function NativeChatSecretGuardBanner({
  guard,
  className
}: {
  guard?: NativeChatSecretGuardView | null
  className?: string
}): React.JSX.Element | null {
  const t = useTranslate()
  if (!guard || guard.kinds.length === 0) {
    return null
  }
  const labels = guard.kinds.map(secretKindLabel).join(', ')
  const dismissLabel = t('components.native-chat.notices.dismiss', 'Dismiss')
  return (
    <div
      role="status"
      aria-live="polite"
      data-native-chat-secret-guard-banner=""
      className={cn(
        'flex flex-wrap items-center gap-2 rounded-md border border-status-warning-border bg-status-warning-background px-2.5 py-1.5 text-xs text-foreground',
        className
      )}
    >
      <ShieldAlert aria-hidden="true" className="size-3.5 shrink-0 text-status-warning-text" />
      <p className="min-w-0 flex-1 leading-5 [overflow-wrap:anywhere]">
        <span className="font-medium text-status-warning-text">
          {t('components.native-chat.secretGuard.detectedPrefix', 'Possible credential pasted:')}
        </span>{' '}
        <span className="text-foreground">{labels}</span>
      </p>
      <div className="flex shrink-0 items-center gap-1">
        <Button type="button" variant="outline" size="xs" onClick={guard.onRedact}>
          {t('components.native-chat.secretGuard.redactInDraft', 'Redact in draft')}
        </Button>
        <Button type="button" variant="ghost" size="xs" onClick={guard.onKeep}>
          {t('components.native-chat.secretGuard.keepAnyway', 'Keep anyway')}
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          aria-label={dismissLabel}
          title={dismissLabel}
          onClick={guard.onKeep}
        >
          <X />
        </Button>
      </div>
    </div>
  )
}
