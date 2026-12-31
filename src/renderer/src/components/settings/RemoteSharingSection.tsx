import { useCallback, useEffect, useRef, useState } from 'react'
import { Check, Copy, RefreshCw } from 'lucide-react'
import type { CerudenTailscaleStatus } from '../../../../preload/api/ceruden-tools/ceruden-tools-api'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'
import { runWithCleanup } from '@/lib/run-with-cleanup'
import { SettingsRow } from './form-controls/SettingsFormControls'
import { ShoulderSharePanel } from './ShoulderSharePanel'
import { SettingsGroup } from './section-layout/SettingsGroup'

function tailscalePill(
  status: CerudenTailscaleStatus | null,
  t: ReturnType<typeof useTranslate>
): { variant: 'success' | 'warning' | 'destructive' | 'compactMuted'; label: string } {
  if (status?.state === 'connected') {
    return {
      variant: 'success',
      label: t('perient.remoteSharing.tailscale.connected', 'Connected')
    }
  }
  if (status?.state === 'not-installed') {
    return {
      variant: 'warning',
      label: t('perient.remoteSharing.tailscale.notFound', 'Tailscale not found')
    }
  }
  if (status?.state === 'error') {
    return {
      variant: 'destructive',
      label: t('perient.remoteSharing.tailscale.error', 'Error')
    }
  }
  return {
    variant: 'compactMuted',
    label: t('perient.remoteSharing.tailscale.stopped', 'Stopped')
  }
}

export function RemoteSharingSection(): React.JSX.Element | null {
  const t = useTranslate()
  const cerudenTools = window.api?.cerudenTools
  const [tailscaleStatus, setTailscaleStatus] = useState<CerudenTailscaleStatus | null>(null)
  const [tailscaleBusy, setTailscaleBusy] = useState(false)
  const [tailscaleError, setTailscaleError] = useState<string | null>(null)
  const [copiedId, setCopiedId] = useState<string | null>(null)
  const mountedRef = useRef(true)

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
    }
  }, [])

  useEffect(() => {
    if (!copiedId) {
      return
    }
    const timer = window.setTimeout(() => setCopiedId(null), 1600)
    return () => window.clearTimeout(timer)
  }, [copiedId])

  useEffect(() => {
    if (!cerudenTools) {
      return
    }
    let cancelled = false
    void cerudenTools.tailscale
      .getStatus()
      .then((next) => {
        if (!cancelled) {
          setTailscaleStatus(next)
        }
      })
      .catch(() => undefined)
    return () => {
      cancelled = true
    }
  }, [cerudenTools])

  const copyValue = useCallback(async (id: string, text: string): Promise<void> => {
    try {
      await navigator.clipboard.writeText(text)
      if (mountedRef.current) {
        setCopiedId(id)
      }
    } catch {
      // Ignore clipboard write errors when window loses focus.
    }
  }, [])

  const runTailscaleTask = useCallback(
    async (task: () => Promise<CerudenTailscaleStatus>, fallback: string): Promise<void> => {
      setTailscaleBusy(true)
      setTailscaleError(null)
      await runWithCleanup(
        async () => {
          try {
            const next = await task()
            if (mountedRef.current) {
              setTailscaleStatus(next)
            }
          } catch (error) {
            if (mountedRef.current) {
              setTailscaleError(
                error instanceof Error && error.message.trim() ? error.message : fallback
              )
            }
          }
        },
        () => {
          if (mountedRef.current) {
            setTailscaleBusy(false)
          }
        }
      )
    },
    []
  )

  if (!cerudenTools) {
    return null
  }

  const pill = tailscalePill(tailscaleStatus, t)
  const tsErrorText = tailscaleError ?? tailscaleStatus?.error ?? null
  const isServing = tailscaleStatus?.serving === true

  return (
    <SettingsGroup
      id="ceruden-remote-sharing"
      title={t('perient.remoteSharing.title', 'Remote & sharing')}
      description={t(
        'perient.remoteSharing.description',
        'Reach Ceruden from your phone over Tailscale, or share a session with a temporary link.'
      )}
    >
      <SettingsRow
        label={t('perient.remoteSharing.tailscale.label', 'Tailscale Serve')}
        labelAccessory={<Badge variant={pill.variant}>{pill.label}</Badge>}
        description={t(
          'perient.remoteSharing.tailscale.description',
          'Zero-cloud-relay encrypted HTTPS access from your phone over your private Tailnet.'
        )}
        control={
          <div className="flex items-center gap-1.5">
            <Button
              type="button"
              variant="ghost-muted"
              size="icon-xs"
              disabled={tailscaleBusy}
              aria-label={t('perient.remoteSharing.tailscale.refresh', 'Refresh Tailscale status')}
              onClick={() =>
                void runTailscaleTask(
                  () => cerudenTools.tailscale.getStatus(),
                  t(
                    'perient.remoteSharing.tailscale.statusError',
                    'Could not read Tailscale status.'
                  )
                )
              }
            >
              <RefreshCw />
            </Button>
            <Button
              type="button"
              variant={isServing ? 'outline' : 'default'}
              size="sm"
              disabled={tailscaleBusy || tailscaleStatus?.state === 'not-installed'}
              onClick={() =>
                void runTailscaleTask(
                  async () =>
                    isServing
                      ? (await cerudenTools.tailscale.stop()).status
                      : cerudenTools.tailscale.start({
                          port: tailscaleStatus?.defaultPort,
                          targetHost: '127.0.0.1'
                        }),
                  t(
                    'perient.remoteSharing.tailscale.toggleError',
                    'Could not update Tailscale Serve.'
                  )
                )
              }
            >
              {isServing
                ? t('perient.remoteSharing.tailscale.stop', 'Stop')
                : t('perient.remoteSharing.tailscale.start', 'Start')}
            </Button>
          </div>
        }
        note={
          <div className="space-y-1.5 pt-1">
            {tailscaleStatus?.httpsUrl ? (
              <div className="flex items-center justify-between gap-2 rounded-md border border-border bg-muted/40 px-2.5 py-1.5">
                <code className="min-w-0 truncate font-mono text-xs text-foreground select-all">
                  {tailscaleStatus.httpsUrl}
                </code>
                <Button
                  type="button"
                  variant="outline"
                  size="xs"
                  onClick={() => void copyValue('tailscale-url', tailscaleStatus.httpsUrl!)}
                >
                  {copiedId === 'tailscale-url' ? <Check /> : <Copy />}
                  <span>
                    {copiedId === 'tailscale-url'
                      ? t('perient.remoteSharing.copied', 'Copied')
                      : t('perient.remoteSharing.copy', 'Copy')}
                  </span>
                </Button>
              </div>
            ) : null}
            {tsErrorText ? (
              <p role="alert" className="text-xs text-destructive">
                {tsErrorText}
              </p>
            ) : null}
          </div>
        }
      />

      <ShoulderSharePanel
        shoulderApi={cerudenTools.shoulder}
        copiedId={copiedId}
        onCopy={copyValue}
      />
    </SettingsGroup>
  )
}
