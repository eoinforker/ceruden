import { useCallback, useEffect, useState } from 'react'
import { Check, Copy, Cpu, Download, RefreshCw } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useMountedRef } from '@/hooks/useMountedRef'
import { useTranslate } from '@/i18n/use-translate'
import { runWithCleanup } from '@/lib/run-with-cleanup'
import {
  copyClipboardText,
  extractNotebookPayload,
  extractYamlPayload,
  FALLBACK_CERUDEN_RUNNERS,
  formatBridgeError,
  getCerudenRunnersApi,
  hasCerudenBridge,
  triggerJsonDownload,
  type CerudenRunnerCatalogEntry,
  type CerudenRunnerId,
  type CerudenRunnerProbeResult
} from './ceruden-engine-bridge'
import { SettingsRow } from './form-controls/SettingsFormControls'
import { SettingsGroup, SettingsGroupSubsection } from './section-layout/SettingsGroup'

const QUANTIZATIONS = ['Q4_K_M', 'Q6_K', 'Q8_0', 'FP16', 'AWQ'] as const

export function CerudenRunnersSettingsPanel(): React.JSX.Element | null {
  const t = useTranslate()
  const mountedRef = useMountedRef()
  const bridgeAvailable = hasCerudenBridge()
  const runnersApi = getCerudenRunnersApi()
  const [catalog, setCatalog] =
    useState<readonly CerudenRunnerCatalogEntry[]>(FALLBACK_CERUDEN_RUNNERS)
  const [baseUrls, setBaseUrls] = useState<Partial<Record<CerudenRunnerId, string>>>({})
  const [probes, setProbes] = useState<Partial<Record<CerudenRunnerId, CerudenRunnerProbeResult>>>(
    {}
  )
  const [probingId, setProbingId] = useState<string | null>(null)
  const [copiedId, setCopiedId] = useState<string | null>(null)
  const [colabModelId, setColabModelId] = useState('Qwen/Qwen2.5-Coder-14B-Instruct')
  const [quantization, setQuantization] = useState<string>('Q4_K_M')
  const [exporting, setExporting] = useState(false)
  const [statusNotice, setStatusNotice] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!copiedId) {
      return
    }
    const timer = window.setTimeout(() => setCopiedId(null), 1600)
    return () => window.clearTimeout(timer)
  }, [copiedId])

  useEffect(() => {
    if (!runnersApi) {
      return
    }
    let cancelled = false
    void runnersApi
      .listCatalog()
      .then((items) => {
        if (!cancelled && Array.isArray(items) && items.length > 0) {
          setCatalog(items)
        }
      })
      .catch(() => undefined)
    return () => {
      cancelled = true
    }
  }, [runnersApi])

  const probeRunner = useCallback(
    async (entry: CerudenRunnerCatalogEntry): Promise<void> => {
      if (!runnersApi) {
        return
      }
      setProbingId(entry.id)
      setError(null)
      await runWithCleanup(
        async () => {
          try {
            const result = await runnersApi.probe({
              id: entry.id,
              baseUrl: baseUrls[entry.id] ?? entry.defaultBaseUrl
            })
            if (mountedRef.current) {
              setProbes((curr) => ({ ...curr, [entry.id]: result }))
            }
          } catch (err) {
            if (mountedRef.current) {
              setError(
                formatBridgeError(
                  err,
                  t('ceruden.settings.runners.probeError', 'Could not probe local runner.')
                )
              )
            }
          }
        },
        () => {
          if (mountedRef.current) {
            setProbingId(null)
          }
        }
      )
    },
    [baseUrls, mountedRef, runnersApi, t]
  )

  const copyModelsYaml = useCallback(
    async (entry: CerudenRunnerCatalogEntry): Promise<void> => {
      if (!runnersApi) {
        return
      }
      setError(null)
      try {
        const probe = probes[entry.id]
        const rendered = await runnersApi.renderModelsYaml({
          runnerId: entry.id,
          baseUrl: baseUrls[entry.id] ?? entry.defaultBaseUrl,
          modelIds: probe?.models.length ? probe.models : ['qwen2.5-coder:14b']
        })
        await copyClipboardText(extractYamlPayload(rendered))
        if (mountedRef.current) {
          setCopiedId(entry.id)
          setStatusNotice(
            t('ceruden.settings.runners.yamlCopied', 'Copied models.yaml snippet for {{name}}.', {
              name: entry.name
            })
          )
        }
      } catch (err) {
        if (mountedRef.current) {
          setError(
            formatBridgeError(
              err,
              t('ceruden.settings.runners.yamlError', 'Could not generate models.yaml.')
            )
          )
        }
      }
    },
    [baseUrls, mountedRef, probes, runnersApi, t]
  )

  const handleExportColab = useCallback(async (): Promise<void> => {
    if (!runnersApi || !colabModelId.trim() || exporting) {
      return
    }
    setExporting(true)
    setError(null)
    await runWithCleanup(
      async () => {
        try {
          const result = await runnersApi.generateColabNotebook({
            modelId: colabModelId.trim(),
            quantization
          })
          const payload = extractNotebookPayload(result, colabModelId.trim())
          triggerJsonDownload(payload.filename, payload.json)
          if (mountedRef.current) {
            setStatusNotice(
              t('ceruden.settings.runners.colabReady', 'Exported Colab L4 notebook: {{file}}', {
                file: payload.filename
              })
            )
          }
        } catch (err) {
          if (mountedRef.current) {
            setError(
              formatBridgeError(
                err,
                t('ceruden.settings.runners.colabError', 'Could not export Colab notebook.')
              )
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
  }, [colabModelId, exporting, mountedRef, quantization, runnersApi, t])

  if (!bridgeAvailable) {
    return null
  }

  return (
    <SettingsGroup
      id="ceruden-open-weight-runners"
      title={t('ceruden.settings.runners.title', 'Open-weight runners')}
      description={t(
        'ceruden.settings.runners.description',
        'Check for model runners on this computer, copy their settings, or export a Google Colab notebook.'
      )}
      action={
        !runnersApi ? (
          <Badge variant="compactMuted">
            {t('ceruden.settings.bridgePending', 'Bridge pending')}
          </Badge>
        ) : undefined
      }
    >
      {catalog.map((entry) => {
        const probe = probes[entry.id]
        const url = baseUrls[entry.id] ?? entry.defaultBaseUrl
        const badgeVariant = probe ? (probe.reachable ? 'success' : 'warning') : 'compactMuted'
        const badgeText = probe
          ? probe.reachable
            ? t('ceruden.settings.runners.online', 'Online{{ms}}', {
                ms: probe.latencyMs !== undefined ? ` · ${probe.latencyMs}ms` : ''
              })
            : t('ceruden.settings.runners.offline', 'Offline')
          : t('ceruden.settings.runners.unchecked', 'Not probed')
        return (
          <SettingsRow
            key={entry.id}
            label={entry.name}
            labelAccessory={<Badge variant={badgeVariant}>{badgeText}</Badge>}
            description={entry.summary}
            control={
              <div className="flex items-center gap-1.5">
                <Button
                  type="button"
                  variant="outline"
                  size="xs"
                  disabled={!runnersApi || probingId === entry.id}
                  onClick={() => void probeRunner(entry)}
                >
                  <RefreshCw />
                  <span>{t('ceruden.settings.runners.probe', 'Probe')}</span>
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="xs"
                  disabled={!runnersApi}
                  onClick={() => void copyModelsYaml(entry)}
                >
                  {copiedId === entry.id ? <Check /> : <Copy />}
                  <span>
                    {copiedId === entry.id
                      ? t('ceruden.common.copied', 'Copied')
                      : t('ceruden.settings.runners.copyYaml', 'models.yaml')}
                  </span>
                </Button>
              </div>
            }
            note={
              <div className="space-y-1.5 pt-1">
                <Input
                  variant="code"
                  density="compact"
                  value={url}
                  aria-label={t('ceruden.settings.runners.baseUrlLabel', '{{name}} base URL', {
                    name: entry.name
                  })}
                  onChange={(e) => setBaseUrls((curr) => ({ ...curr, [entry.id]: e.target.value }))}
                />
                {probe?.models.length ? (
                  <p className="font-mono text-3xs text-muted-foreground">
                    {t('ceruden.settings.runners.modelsFound', 'Models: {{list}}', {
                      list: probe.models.slice(0, 6).join(', ')
                    })}
                  </p>
                ) : null}
                {probe?.error ? <p className="text-2xs text-destructive">{probe.error}</p> : null}
              </div>
            }
          />
        )
      })}

      <SettingsGroupSubsection
        title={t('ceruden.settings.runners.colabTitle', 'Google Colab L4 (24 GB) Notebook')}
        description={t(
          'ceruden.settings.runners.colabDescription',
          'Export a secret-free .ipynb notebook to host an open-weight model on a Colab L4 GPU.'
        )}
      >
        <div className="flex flex-wrap items-center gap-2 pb-4">
          <Input
            variant="code"
            density="compact"
            value={colabModelId}
            aria-label={t('ceruden.settings.runners.colabModelLabel', 'Colab model ID')}
            onChange={(e) => setColabModelId(e.target.value)}
            className="min-w-52 flex-1"
          />
          <div className="inline-flex items-center gap-1">
            {QUANTIZATIONS.map((q) => (
              <Button
                key={q}
                type="button"
                variant={quantization === q ? 'default' : 'outline'}
                size="xs-compact"
                onClick={() => setQuantization(q)}
              >
                {q}
              </Button>
            ))}
          </div>
          <Button
            type="button"
            size="xs"
            disabled={!runnersApi || !colabModelId.trim() || exporting}
            onClick={() => void handleExportColab()}
          >
            <Download />
            <Cpu />
            <span>{t('ceruden.settings.runners.exportColab', 'Export Colab L4 .ipynb')}</span>
          </Button>
        </div>
      </SettingsGroupSubsection>

      {statusNotice ? <p className="pb-3 text-xs text-muted-foreground">{statusNotice}</p> : null}
      {error ? (
        <p role="alert" className="pb-3 text-xs text-destructive">
          {error}
        </p>
      ) : null}
    </SettingsGroup>
  )
}
