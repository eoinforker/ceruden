import { useCallback, useState } from 'react'
import { Download, ShieldAlert, ShieldCheck, ShieldHalf } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useMountedRef } from '@/hooks/useMountedRef'
import { useTranslate } from '@/i18n/use-translate'
import { useActiveWorktree } from '@/store/workspaces/selection/use-selected-worktree'
import { runWithCleanup } from '@/lib/run-with-cleanup'
import {
  extractSarifPayload,
  getCerudenHygieneApi,
  hasCerudenBridge,
  triggerJsonDownload,
  type CerudenHygieneAuditResult,
  type CerudenHygieneCheck
} from './ceruden-engine-bridge'
import { SettingsRow } from './form-controls/SettingsFormControls'
import { SettingsGroup } from './section-layout/SettingsGroup'

function checkStatusVariant(
  status: CerudenHygieneCheck['status']
): 'success' | 'warning' | 'destructive' {
  if (status === 'pass') {
    return 'success'
  }
  if (status === 'warn') {
    return 'warning'
  }
  return 'destructive'
}

export function CerudenSecurityHygienePanel(): React.JSX.Element | null {
  const t = useTranslate()
  const mountedRef = useMountedRef()
  const activeWorktree = useActiveWorktree()
  const bridgeAvailable = hasCerudenBridge()
  const hygieneApi = getCerudenHygieneApi()

  const [customPath, setCustomPath] = useState('')
  const [scanning, setScanning] = useState(false)
  const [exporting, setExporting] = useState(false)
  const [result, setResult] = useState<CerudenHygieneAuditResult | null>(null)
  const [sarifNotice, setSarifNotice] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const workspacePath = customPath.trim() || activeWorktree?.path || ''

  const handleRunAudit = useCallback(async (): Promise<void> => {
    if (!hygieneApi || !workspacePath || scanning) {
      return
    }
    setScanning(true)
    setError(null)
    setSarifNotice(null)
    await runWithCleanup(
      async () => {
        try {
          const next = await hygieneApi.runAudit({ workspacePath })
          if (mountedRef.current) {
            setResult(next)
          }
        } catch (err) {
          if (mountedRef.current) {
            setError(
              err instanceof Error && err.message.trim()
                ? err.message
                : t('ceruden.settings.hygiene.scanError', 'Could not run workspace hygiene audit.')
            )
          }
        }
      },
      () => {
        if (mountedRef.current) {
          setScanning(false)
        }
      }
    )
  }, [hygieneApi, mountedRef, scanning, t, workspacePath])

  const handleExportSarif = useCallback(async (): Promise<void> => {
    if (!hygieneApi || !workspacePath || exporting) {
      return
    }
    setExporting(true)
    setError(null)
    await runWithCleanup(
      async () => {
        try {
          const raw = await hygieneApi.exportSarif({ workspacePath })
          const payload = extractSarifPayload(raw)
          triggerJsonDownload(payload.filename, payload.json)
          if (mountedRef.current) {
            setSarifNotice(
              payload.savedPath
                ? t('ceruden.settings.hygiene.sarifSaved', 'Exported SARIF 2.1.0 to {{path}}.', {
                    path: payload.savedPath
                  })
                : t('ceruden.settings.hygiene.sarifDownloaded', 'Downloaded SARIF 2.1.0 report.')
            )
          }
        } catch (err) {
          if (mountedRef.current) {
            setError(
              err instanceof Error && err.message.trim()
                ? err.message
                : t('ceruden.settings.hygiene.sarifError', 'Could not export SARIF report.')
            )
          }
        }
      },
      () => {
        if (mountedRef.current) {
          setExporting(false)
        }
      }
    )
  }, [exporting, hygieneApi, mountedRef, t, workspacePath])

  if (!bridgeAvailable) {
    return null
  }

  const scoreVariant = !result
    ? 'compactMuted'
    : result.counts.fail > 0
      ? 'destructive'
      : result.counts.warn > 0
        ? 'warning'
        : 'success'

  return (
    <SettingsGroup
      id="ceruden-security-hygiene"
      title={t('ceruden.settings.hygiene.title', 'Security, License & Brand Hygiene')}
      description={t(
        'ceruden.settings.hygiene.description',
        'Scan workspaces for hardcoded secrets, AGPL/GPL license risks, metadata/header gaps, and brand drift with SARIF 2.1.0 export.'
      )}
      action={
        result ? (
          <Badge variant={scoreVariant}>
            {t('ceruden.settings.hygiene.score', 'Score {{score}}/100', { score: result.score })}
          </Badge>
        ) : !hygieneApi ? (
          <Badge variant="compactMuted">
            {t('ceruden.settings.bridgePending', 'Bridge pending')}
          </Badge>
        ) : undefined
      }
    >
      <SettingsRow
        label={t('ceruden.settings.hygiene.workspaceLabel', 'Target workspace')}
        description={t(
          'ceruden.settings.hygiene.workspaceDescription',
          'Static checks cover secrets, AGPL/GPL copyleft checks, security headers, and Ceruden brand tokens.'
        )}
        control={
          <div className="flex items-center gap-1.5">
            <Button
              type="button"
              size="xs"
              disabled={!hygieneApi || !workspacePath || scanning}
              onClick={() => void handleRunAudit()}
            >
              {result?.counts.fail ? <ShieldAlert /> : result ? <ShieldCheck /> : <ShieldHalf />}
              <span>
                {scanning
                  ? t('ceruden.settings.hygiene.scanning', 'Scanning…')
                  : t('ceruden.settings.hygiene.runScan', 'Run audit')}
              </span>
            </Button>
            <Button
              type="button"
              variant="outline"
              size="xs"
              disabled={!hygieneApi || !workspacePath || exporting}
              onClick={() => void handleExportSarif()}
            >
              <Download />
              <span>{t('ceruden.settings.hygiene.exportSarif', 'Export SARIF 2.1.0')}</span>
            </Button>
          </div>
        }
        note={
          <div className="space-y-2 pt-1">
            <Input
              variant="code"
              density="compact"
              value={customPath}
              placeholder={
                activeWorktree?.path ??
                t('ceruden.settings.hygiene.pathPlaceholder', '/path/to/workspace')
              }
              aria-label={t('ceruden.settings.hygiene.pathInputLabel', 'Workspace path to audit')}
              onChange={(e) => setCustomPath(e.target.value)}
            />

            {result ? (
              <div className="space-y-2 pt-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <Badge variant="success">
                    {t('ceruden.settings.hygiene.passCount', '{{count}} pass', {
                      count: result.counts.pass
                    })}
                  </Badge>
                  <Badge variant="warning">
                    {t('ceruden.settings.hygiene.warnCount', '{{count}} warn', {
                      count: result.counts.warn
                    })}
                  </Badge>
                  <Badge variant="destructive">
                    {t('ceruden.settings.hygiene.failCount', '{{count}} fail', {
                      count: result.counts.fail
                    })}
                  </Badge>
                </div>

                <ul className="divide-y divide-border rounded-lg border border-border bg-background/60">
                  {result.checks.slice(0, 12).map((check) => (
                    <li key={check.id} className="space-y-1 px-2.5 py-2 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-1.5">
                        <span className="font-medium text-foreground">{check.label}</span>
                        <div className="flex items-center gap-1">
                          <Badge variant="compactSubtle">{check.category}</Badge>
                          <Badge variant={checkStatusVariant(check.status)}>{check.status}</Badge>
                        </div>
                      </div>
                      <p className="text-2xs text-muted-foreground">{check.detail}</p>
                      {check.remediation ? (
                        <p className="text-2xs text-foreground">{check.remediation}</p>
                      ) : null}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}

            {sarifNotice ? <p className="text-2xs text-muted-foreground">{sarifNotice}</p> : null}
            {error ? (
              <p role="alert" className="text-2xs text-destructive">
                {error}
              </p>
            ) : null}
          </div>
        }
      />
    </SettingsGroup>
  )
}
