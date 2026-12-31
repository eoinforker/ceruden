import { useCallback, useEffect, useState } from 'react'
import { Check, ChevronDown, ChevronRight, Copy, RefreshCw, Trash2 } from 'lucide-react'
import type {
  CerudenShoulderAuditItem,
  CerudenShoulderScope,
  CerudenShoulderSessionSummary,
  CerudenToolsApi
} from '../../../../preload/api/ceruden-tools/ceruden-tools-api'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { useMountedRef } from '@/hooks/useMountedRef'
import { useTranslate } from '@/i18n/use-translate'
import { runWithCleanup } from '@/lib/run-with-cleanup'
import { SettingsSegmentedControl } from './form-controls/SettingsFormControls'
import { SettingsGroupSubsection } from './section-layout/SettingsGroup'

function formatRemaining(expiresAt: number): string {
  const mins = Math.max(1, Math.ceil((expiresAt - Date.now()) / 60_000))
  const hours = Math.floor(mins / 60)
  const rem = mins % 60
  return hours > 0 ? (rem > 0 ? `${hours}h ${rem}m` : `${hours}h`) : `${mins}m`
}

function formatAuditTime(iso: string): string {
  const d = new Date(iso)
  return Number.isNaN(d.getTime())
    ? iso
    : d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })
}

export function ShoulderSharePanel({
  shoulderApi,
  copiedId,
  onCopy
}: {
  shoulderApi: CerudenToolsApi['shoulder']
  copiedId: string | null
  onCopy: (id: string, text: string) => Promise<void>
}): React.JSX.Element {
  const t = useTranslate()
  const [scope, setScope] = useState<CerudenShoulderScope>('read-only')
  const [ttlMinutes, setTtlMinutes] = useState<number>(60)
  const [sessions, setSessions] = useState<CerudenShoulderSessionSummary[]>([])
  const [auditLog, setAuditLog] = useState<CerudenShoulderAuditItem[]>([])
  const [auditOpen, setAuditOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const mountedRef = useMountedRef()

  useEffect(() => {
    let cancelled = false
    void Promise.all([
      shoulderApi.listSessions().catch(() => []),
      shoulderApi.getAuditLog().catch(() => [])
    ]).then(([activeSessions, entries]) => {
      if (!cancelled) {
        setSessions(activeSessions)
        setAuditLog(entries)
      }
    })
    return () => {
      cancelled = true
    }
  }, [shoulderApi])

  const refresh = useCallback(async (): Promise<void> => {
    const [nextSessions, nextAudit] = await Promise.all([
      shoulderApi.listSessions(),
      shoulderApi.getAuditLog()
    ])
    if (mountedRef.current) {
      setSessions(nextSessions)
      setAuditLog(nextAudit)
    }
  }, [mountedRef, shoulderApi])

  const runTask = useCallback(
    async (task: () => Promise<void>, fallback: string): Promise<void> => {
      setBusy(true)
      setError(null)
      await runWithCleanup(
        async () => {
          try {
            await task()
            await refresh()
          } catch (err) {
            if (mountedRef.current) {
              setError(err instanceof Error && err.message.trim() ? err.message : fallback)
            }
          }
        },
        () => {
          if (mountedRef.current) {
            setBusy(false)
          }
        }
      )
    },
    [mountedRef, refresh]
  )

  const readOnlyLabel = t('perient.remoteSharing.shoulder.readOnly', 'Read-only')
  const guidedLabel = t('perient.remoteSharing.shoulder.guided', 'Guided')
  const copiedLabel = t('perient.remoteSharing.copied', 'Copied')

  return (
    <SettingsGroupSubsection
      title={t('perient.remoteSharing.shoulder.title', 'Over-the-shoulder share')}
      description={t(
        'perient.remoteSharing.shoulder.description',
        'Start an on-demand loopback share with scoped capability links and instant revocation.'
      )}
    >
      <div className="space-y-3 pb-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <SettingsSegmentedControl
              size="sm"
              ariaLabel={t('perient.remoteSharing.shoulder.scopeAria', 'Share scope')}
              value={scope}
              onChange={setScope}
              options={[
                { value: 'read-only', label: readOnlyLabel },
                { value: 'guided', label: guidedLabel }
              ]}
            />
            <SettingsSegmentedControl
              size="sm"
              ariaLabel={t('perient.remoteSharing.shoulder.ttlAria', 'Session duration')}
              value={ttlMinutes}
              onChange={setTtlMinutes}
              options={[
                { value: 15, label: t('perient.remoteSharing.shoulder.ttl15m', '15m') },
                { value: 60, label: t('perient.remoteSharing.shoulder.ttl1h', '1h') },
                { value: 240, label: t('perient.remoteSharing.shoulder.ttl4h', '4h') }
              ]}
            />
          </div>
          <Button
            type="button"
            variant="default"
            size="sm"
            disabled={busy}
            onClick={() =>
              void runTask(
                async () => {
                  const label =
                    scope === 'guided'
                      ? t('perient.remoteSharing.shoulder.guidedDefaultLabel', 'Guided session')
                      : t('perient.remoteSharing.shoulder.readOnlyDefaultLabel', 'Read-only view')
                  await shoulderApi.createSession({ scope, ttlMinutes, label })
                },
                t('perient.remoteSharing.shoulder.createError', 'Could not start share session.')
              )
            }
          >
            {t('perient.remoteSharing.shoulder.startShare', 'Start Share')}
          </Button>
        </div>

        {sessions.length > 0 ? (
          <div className="divide-y divide-border rounded-lg border border-border">
            {sessions.map((session) => (
              <div
                key={session.id}
                className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5"
              >
                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-xs font-medium text-foreground">{session.label}</span>
                    <Badge variant="compactOutline">
                      {session.scope === 'guided' ? guidedLabel : readOnlyLabel}
                    </Badge>
                    <Badge variant="compactMuted">
                      {t('perient.remoteSharing.shoulder.expiresIn', '{{remaining}} left', {
                        remaining: formatRemaining(session.expiresAt)
                      })}
                    </Badge>
                  </div>
                  <p className="truncate font-mono text-2xs text-muted-foreground select-all">
                    {session.url}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  <Button
                    type="button"
                    variant="outline"
                    size="xs"
                    onClick={() => void onCopy(session.id, session.url)}
                  >
                    {copiedId === session.id ? <Check /> : <Copy />}
                    <span>
                      {copiedId === session.id
                        ? copiedLabel
                        : t('perient.remoteSharing.shoulder.copyLink', 'Copy Link')}
                    </span>
                  </Button>
                  <Button
                    type="button"
                    variant="ghost-muted-destructive"
                    size="xs"
                    disabled={busy}
                    onClick={() =>
                      void runTask(
                        async () => {
                          await shoulderApi.revokeSession(session.id)
                        },
                        t(
                          'perient.remoteSharing.shoulder.revokeError',
                          'Could not revoke share session.'
                        )
                      )
                    }
                  >
                    <Trash2 />
                    <span>{t('perient.remoteSharing.shoulder.revoke', 'Revoke')}</span>
                  </Button>
                </div>
              </div>
            ))}
          </div>
        ) : null}

        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <Button
              type="button"
              variant="disclosure"
              size="xs"
              aria-expanded={auditOpen}
              onClick={() => {
                const next = !auditOpen
                setAuditOpen(next)
                if (next) {
                  void refresh().catch(() => undefined)
                }
              }}
            >
              {auditOpen ? <ChevronDown /> : <ChevronRight />}
              <span>
                {t('perient.remoteSharing.shoulder.auditLogToggle', 'Audit log ({{count}})', {
                  count: auditLog.length
                })}
              </span>
            </Button>
            {auditOpen ? (
              <Button
                type="button"
                variant="ghost-muted"
                size="icon-xs"
                aria-label={t('perient.remoteSharing.shoulder.refreshAudit', 'Refresh audit log')}
                onClick={() => void refresh().catch(() => undefined)}
              >
                <RefreshCw />
              </Button>
            ) : null}
          </div>
          {auditOpen ? (
            <div className="scrollbar-sleek max-h-44 overflow-y-auto rounded-lg border border-border bg-muted/30">
              {auditLog.length === 0 ? (
                <p className="px-3 py-2.5 text-xs text-muted-foreground">
                  {t(
                    'perient.remoteSharing.shoulder.auditEmpty',
                    'No over-the-shoulder activity recorded yet.'
                  )}
                </p>
              ) : (
                <div className="divide-y divide-border">
                  {auditLog.map((entry) => (
                    <div
                      key={`${entry.sessionId}:${entry.seq}:${entry.at}`}
                      className="flex items-center justify-between gap-2 px-3 py-1.5 text-2xs"
                    >
                      <div className="flex min-w-0 items-center gap-1.5">
                        <span className="shrink-0 font-mono text-muted-foreground">
                          {formatAuditTime(entry.at)}
                        </span>
                        <Badge variant="compactMuted">{entry.action}</Badge>
                        <span className="truncate text-muted-foreground">{entry.sessionLabel}</span>
                      </div>
                      <span className="shrink-0 font-mono text-muted-foreground">
                        {entry.status}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : null}
        </div>
        {error ? (
          <p role="alert" className="text-xs text-destructive">
            {error}
          </p>
        ) : null}
      </div>
    </SettingsGroupSubsection>
  )
}
