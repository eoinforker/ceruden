import { useState } from 'react'
import { CheckCircle2, Eye, EyeOff, KeyRound, Lock, ShieldAlert, ShieldCheck } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import { runWithCleanup } from '@/lib/run-with-cleanup'

export type CerudenSecretSourceMode = 'direct' | 'onepassword'

export type CerudenSecretSubmission =
  | { readonly mode: 'direct'; readonly envVar: string; readonly value: string }
  | { readonly mode: 'onepassword'; readonly envVar: string; readonly reference: string }

export type CerudenSecretVerifyResult = { readonly ok: boolean; readonly message?: string }

const ONE_PASSWORD_REF_RE = /^op:\/\/[^/\s]+\/[^/\s]+\/[^/\s]+(?:\/[^/\s]+)?$/

export function isValidOnePasswordRef(value: string): boolean {
  return ONE_PASSWORD_REF_RE.test(value.trim())
}

export function maskSecretValue(value: string): string {
  const len = value.length
  if (len === 0) {
    return ''
  }
  return len <= 4 ? '••••' : `${'•'.repeat(Math.min(12, len - 2))}${value.slice(-2)}`
}

export type CerudenSecretRequestCardProps = {
  readonly envVar: string
  readonly reason: string
  readonly suggestedVaultHint?: string
  readonly status?: 'pending' | 'submitted' | 'declined'
  readonly onVerify?: (
    payload: CerudenSecretSubmission
  ) => Promise<CerudenSecretVerifyResult> | CerudenSecretVerifyResult
  readonly onSubmit?: (payload: CerudenSecretSubmission) => void | Promise<void>
  readonly onDecline?: () => void
  readonly className?: string
}

export function CerudenSecretRequestCard({
  envVar,
  reason,
  suggestedVaultHint = 'op://Engineering/API-Keys/token',
  status = 'pending',
  onVerify,
  onSubmit,
  onDecline,
  className
}: CerudenSecretRequestCardProps): React.JSX.Element {
  const t = useTranslate()
  const [mode, setMode] = useState<CerudenSecretSourceMode>('direct')
  const [directValue, setDirectValue] = useState('')
  const [showSecret, setShowSecret] = useState(false)
  const [opRef, setOpRef] = useState('')
  const [verifying, setVerifying] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [verifyResult, setVerifyResult] = useState<CerudenSecretVerifyResult | null>(null)

  const trimmedDirect = directValue.trim()
  const trimmedRef = opRef.trim()
  const opRefValid = isValidOnePasswordRef(trimmedRef)
  const canAct = mode === 'direct' ? trimmedDirect.length > 0 : opRefValid

  const buildPayload = (): CerudenSecretSubmission =>
    mode === 'direct'
      ? { mode: 'direct', envVar, value: trimmedDirect }
      : { mode: 'onepassword', envVar, reference: trimmedRef }

  const handleVerify = async (): Promise<void> => {
    if (!canAct || verifying) {
      return
    }
    setVerifying(true)
    setVerifyResult(null)
    await runWithCleanup(
      async () => {
        try {
          const res = onVerify
            ? await onVerify(buildPayload())
            : {
                ok: true,
                message:
                  mode === 'onepassword'
                    ? t('ceruden.secret.opFormatValid', 'Valid 1Password reference format.')
                    : t('ceruden.secret.readyToInject', 'Ready to inject into secure runtime env.')
              }
          setVerifyResult(res)
        } catch (err) {
          setVerifyResult({
            ok: false,
            message:
              err instanceof Error && err.message.trim()
                ? err.message
                : t('ceruden.secret.verifyFailed', 'Secret verification failed.')
          })
        }
      },
      () => {
        setVerifying(false)
      }
    )
  }

  const handleSubmit = async (): Promise<void> => {
    if (!canAct || submitting) {
      return
    }
    setSubmitting(true)
    await runWithCleanup(
      async () => {
        await onSubmit?.(buildPayload())
        setDirectValue('')
        setShowSecret(false)
      },
      () => {
        setSubmitting(false)
      }
    )
  }

  return (
    <section
      data-ceruden-secret-request={envVar}
      className={cn(
        'space-y-3 rounded-xl border border-border bg-card p-3 text-card-foreground shadow-xs',
        className
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <Lock className="size-3.5 shrink-0 text-primary" />
          <span className="text-xs font-semibold text-foreground">
            {t('ceruden.secret.title', 'Secret requested')}
          </span>
          <Badge variant="compactOutline">{envVar}</Badge>
        </div>
        <Badge variant={status === 'submitted' ? 'success' : 'compactMuted'}>
          {status === 'submitted'
            ? t('ceruden.secret.statusProvided', 'Provided securely')
            : status === 'declined'
              ? t('ceruden.secret.statusDeclined', 'Declined')
              : t('ceruden.secret.neverInChat', 'Never written to chat history')}
        </Badge>
      </div>

      <p className="text-xs text-muted-foreground">{reason}</p>

      {status === 'pending' ? (
        <>
          <div className="inline-flex rounded-lg border border-border bg-muted/40 p-0.5">
            {(['direct', 'onepassword'] as const).map((option) => (
              <button
                key={option}
                type="button"
                onClick={() => {
                  setMode(option)
                  setVerifyResult(null)
                }}
                className={cn(
                  'cursor-pointer rounded-md px-2.5 py-1 text-2xs font-medium transition-colors',
                  mode === option
                    ? 'bg-background text-foreground shadow-xs'
                    : 'text-muted-foreground hover:text-foreground'
                )}
              >
                {option === 'direct'
                  ? t('ceruden.secret.modeDirect', 'Direct entry')
                  : t('ceruden.secret.modeOnePassword', '1Password (op://)')}
              </button>
            ))}
          </div>

          {mode === 'direct' ? (
            <div className="flex items-center gap-1.5">
              <Input
                type={showSecret ? 'text' : 'password'}
                autoComplete="off"
                spellCheck={false}
                density="compact"
                value={directValue}
                aria-label={t('ceruden.secret.directInputLabel', 'Secret value for {{envVar}}', {
                  envVar
                })}
                placeholder={t('ceruden.secret.directPlaceholder', 'Paste secret value…')}
                onChange={(e) => {
                  setDirectValue(e.target.value)
                  setVerifyResult(null)
                }}
              />
              <Button
                type="button"
                variant="ghost-muted"
                size="icon-xs"
                aria-label={
                  showSecret
                    ? t('ceruden.secret.hideValue', 'Hide secret')
                    : t('ceruden.secret.showValue', 'Reveal secret')
                }
                onClick={() => setShowSecret((curr) => !curr)}
              >
                {showSecret ? <EyeOff /> : <Eye />}
              </Button>
            </div>
          ) : (
            <div className="space-y-1">
              <Input
                variant="code"
                density="compact"
                autoComplete="off"
                spellCheck={false}
                value={opRef}
                aria-label={t('ceruden.secret.opInputLabel', '1Password reference')}
                placeholder={suggestedVaultHint}
                onChange={(e) => {
                  setOpRef(e.target.value)
                  setVerifyResult(null)
                }}
              />
              {trimmedRef && !opRefValid ? (
                <p className="text-2xs text-destructive">
                  {t(
                    'ceruden.secret.opFormatError',
                    'Use op://vault/item/field format (no spaces).'
                  )}
                </p>
              ) : null}
            </div>
          )}

          {verifyResult ? (
            <div
              role="status"
              className={cn(
                'flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-2xs',
                verifyResult.ok
                  ? 'border-status-success-border bg-status-success-background text-status-success'
                  : 'border-destructive/30 bg-destructive/10 text-destructive'
              )}
            >
              {verifyResult.ok ? (
                <ShieldCheck className="size-3.5 shrink-0" />
              ) : (
                <ShieldAlert className="size-3.5 shrink-0" />
              )}
              <span>
                {verifyResult.message ??
                  (verifyResult.ok
                    ? t('ceruden.secret.verified', 'Verified')
                    : t('ceruden.secret.invalid', 'Invalid secret'))}
              </span>
            </div>
          ) : null}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
            <span className="text-2xs text-muted-foreground">
              {t(
                'ceruden.secret.redactionNotice',
                'Injected into runtime memory only, omitted from transcripts.'
              )}
            </span>
            <div className="flex shrink-0 items-center gap-1.5">
              {onDecline ? (
                <Button type="button" variant="ghost-muted" size="xs" onClick={onDecline}>
                  {t('ceruden.secret.decline', 'Decline')}
                </Button>
              ) : null}
              <Button
                type="button"
                variant="outline"
                size="xs"
                disabled={!canAct || verifying}
                onClick={() => void handleVerify()}
              >
                <CheckCircle2 />
                <span>{t('ceruden.secret.verify', 'Verify')}</span>
              </Button>
              <Button
                type="button"
                size="xs"
                disabled={!canAct || submitting}
                onClick={() => void handleSubmit()}
              >
                <KeyRound />
                <span>{t('ceruden.secret.provide', 'Provide secret')}</span>
              </Button>
            </div>
          </div>
        </>
      ) : null}
    </section>
  )
}
