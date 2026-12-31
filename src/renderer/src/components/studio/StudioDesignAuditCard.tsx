import type React from 'react'
import { useCallback, useEffect, useState } from 'react'
import { Check, ChevronDown, ChevronRight, Contrast, Loader2, Send } from 'lucide-react'
import { toast } from 'sonner'
import type { CerudenDesignAuditSummary } from '../../../../preload/api/ceruden-tools/ceruden-tools-api'
import { getTerminalFileContext } from '@/components/terminal-pane/host-files/terminal-file-path-mapping'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { useMountedRef } from '@/hooks/useMountedRef'
import { useTranslate } from '@/i18n/use-translate'
import { useActiveWorktree } from '@/store/workspaces/selection/use-selected-worktree'
import { runWithCleanup } from '@/lib/run-with-cleanup'
import { isPaintableThemeColorValue } from '../../../../shared/theme/theme-color-value-policy'
import { deliverStudioPrompt } from './studio-agent-delivery'

export function formatDesignAuditPrompt(
  summary: CerudenDesignAuditSummary,
  pageUrl: string
): string {
  const failing = summary.contrastChecks.filter((c) => !c.pass).slice(0, 12)
  const tokenErrors = summary.issues
    .filter((i) => i.severity === 'error' && i.code !== 'contrast_fail')
    .slice(0, 8)
  const { aaPass, total, aaaPass, aaFail } = summary.contrastSummary
  const lines = [
    'Ceruden Design Engine Audit Findings',
    `Workspace: ${summary.workspacePath}`,
    ...(pageUrl ? [`Preview URL: ${pageUrl}`] : []),
    `DTCG Tokens: ${summary.tokenCount} across ${summary.scannedFiles} files`,
    `WCAG Contrast: ${aaPass}/${total} AA pass (${aaaPass} AAA pass, ${aaFail} failing)`
  ]
  if (failing.length > 0) {
    const rows = failing.map(
      (c) =>
        `- ${c.label}: ${c.foreground} on ${c.background} (${c.ratio}:1)${c.suggestedFg ? ` → suggested fg ${c.suggestedFg}` : ''}`
    )
    lines.push('', 'Failing WCAG AA Contrast Pairs:', ...rows)
  }
  if (tokenErrors.length > 0) {
    const rows = tokenErrors.map((i) => `- [${i.code}] ${i.path}: ${i.message}`)
    lines.push('', 'Token Integrity Errors:', ...rows)
  }
  return `${lines.join('\n')}\n\nPlease fix these design token and WCAG contrast issues while preserving the design system.`
}

const swatchStyle = (
  color: string
): (React.CSSProperties & Record<`--${string}`, string>) | undefined =>
  isPaintableThemeColorValue(color) ? { '--ceruden-swatch': color } : undefined

export function StudioDesignAuditCard({ pageUrl }: { pageUrl: string }): React.JSX.Element | null {
  const t = useTranslate()
  const activeWorktree = useActiveWorktree()
  const cerudenTools = window.api?.cerudenTools
  const [expanded, setExpanded] = useState(false)
  const [auditing, setAuditing] = useState(false)
  const [sending, setSending] = useState(false)
  const [sentFlash, setSentFlash] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [summary, setSummary] = useState<CerudenDesignAuditSummary | null>(null)
  const mountedRef = useMountedRef()

  useEffect(() => {
    if (!sentFlash) {
      return
    }
    const timer = window.setTimeout(() => setSentFlash(false), 1800)
    return () => window.clearTimeout(timer)
  }, [sentFlash])

  const workspacePath = (() => {
    if (!activeWorktree?.path) {
      return ''
    }
    const context = getTerminalFileContext(activeWorktree.id, activeWorktree.path)
    return context.sourceHostResolved && context.target.kind === 'local' && !context.connectionId
      ? activeWorktree.path
      : ''
  })()

  const handleRunAudit = useCallback(async (): Promise<void> => {
    if (!cerudenTools || !workspacePath || auditing) {
      return
    }
    setExpanded(true)
    setAuditing(true)
    setError(null)
    await runWithCleanup(
      async () => {
        try {
          const result = await cerudenTools.runDesignAudit({ workspacePath })
          if (mountedRef.current) {
            setSummary(result)
          }
        } catch (err) {
          const msg =
            err instanceof Error && err.message.trim()
              ? err.message
              : t('perient.studio.audit.failed', 'Could not audit workspace design tokens.')
          if (mountedRef.current) {
            setError(msg)
          }
        }
      },
      () => {
        if (mountedRef.current) {
          setAuditing(false)
        }
      }
    )
  }, [auditing, mountedRef, cerudenTools, t, workspacePath])

  const handleSendToAgent = useCallback(async (): Promise<void> => {
    if (!summary || sending) {
      return
    }
    setSending(true)
    await runWithCleanup(
      async () => {
        const outcome = await deliverStudioPrompt({
          worktreeId: activeWorktree?.id,
          annotationSend: activeWorktree?.id ? { activeGroupId: undefined } : null,
          webview: null,
          prompt: formatDesignAuditPrompt(summary, pageUrl)
        })
        if (!mountedRef.current) {
          return
        }
        if (outcome.kind === 'sent' || outcome.kind === 'copied') {
          setSentFlash(true)
          toast.success(
            outcome.kind === 'sent'
              ? t('perient.studio.action.sentToAgent', 'Sent to agent')
              : t('perient.studio.action.copiedToClipboard', 'Copied to clipboard'),
            outcome.kind === 'sent' ? { description: outcome.targetLabel } : undefined
          )
        } else if (outcome.kind === 'failed' || outcome.kind === 'unconfirmed') {
          toast.info(outcome.message)
        }
      },
      () => {
        if (mountedRef.current) {
          setSending(false)
        }
      }
    )
  }, [activeWorktree?.id, mountedRef, pageUrl, sending, summary, t])

  if (!cerudenTools) {
    return null
  }

  const failingChecks = summary ? summary.contrastChecks.filter((c) => !c.pass).slice(0, 6) : []
  const tokenErrors = summary
    ? summary.issues.filter((i) => i.severity === 'error' && i.code !== 'contrast_fail').slice(0, 3)
    : []
  const stats = summary?.contrastSummary
  const aaVariant =
    !stats || stats.total === 0 ? 'compactMuted' : stats.aaFail > 0 ? 'destructive' : 'success'

  return (
    <section
      className="shrink-0 border-t border-border bg-card"
      aria-label={t('perient.studio.audit.sectionAria', 'Design token and contrast audit')}
    >
      <div className="space-y-2 px-3 py-2">
        <button
          type="button"
          className="studio-section-trigger"
          aria-expanded={expanded}
          onClick={() => setExpanded((open) => !open)}
        >
          <span className="inline-flex items-center gap-1.5">
            <Contrast className="size-3.5" />
            <span>{t('perient.studio.audit.heading', 'Design Audit')}</span>
          </span>
          {expanded ? <ChevronDown className="size-3.5" /> : <ChevronRight className="size-3.5" />}
        </button>
        <Button
          type="button"
          variant="outline"
          size="xs"
          className="w-full"
          disabled={auditing || !workspacePath}
          onClick={() => void handleRunAudit()}
        >
          {auditing ? <Loader2 className="animate-spin" /> : <Contrast />}
          <span>
            {auditing
              ? t('perient.studio.audit.running', 'Auditing tokens…')
              : t('perient.studio.audit.runButton', 'Audit tokens & contrast')}
          </span>
        </Button>
      </div>
      {expanded && (summary || error || !workspacePath) && (
        <div className="scrollbar-sleek max-h-64 space-y-2.5 overflow-y-auto border-t border-border px-3 py-2.5">
          {!workspacePath && (
            <p className="text-2xs text-muted-foreground">
              {t(
                'perient.studio.audit.noWorkspace',
                'Open a local workspace worktree to audit DTCG tokens and WCAG contrast.'
              )}
            </p>
          )}
          {error && (
            <p role="alert" className="text-2xs text-destructive">
              {error}
            </p>
          )}
          {summary && stats && (
            <>
              <div className="flex flex-wrap items-center gap-1.5">
                <Badge variant="compactOutline">
                  {t('perient.studio.audit.tokenCount', '{{count}} DTCG tokens', {
                    count: summary.tokenCount
                  })}
                </Badge>
                <Badge variant={aaVariant}>
                  {t('perient.studio.audit.aaSummary', 'AA {{pass}}/{{total}}', {
                    pass: stats.aaPass,
                    total: stats.total
                  })}
                </Badge>
                {stats.total > 0 && (
                  <Badge variant="compactMuted">
                    {t('perient.studio.audit.aaaSummary', 'AAA {{pass}}/{{total}}', {
                      pass: stats.aaaPass,
                      total: stats.total
                    })}
                  </Badge>
                )}
              </div>
              <p className="text-2xs text-muted-foreground">
                {t(
                  'perient.studio.audit.scanStats',
                  'Scanned {{files}} files ({{colors}} color, {{spacing}} spacing, {{radius}} radius).',
                  {
                    files: summary.scannedFiles,
                    colors: summary.groups.color,
                    spacing: summary.groups.spacing,
                    radius: summary.groups.radius
                  }
                )}
              </p>
              {failingChecks.length > 0 ? (
                <div className="divide-y divide-border rounded-md border border-border bg-background/60">
                  {failingChecks.map((check) => (
                    <div
                      key={`${check.label}:${check.foreground}:${check.background}`}
                      className="space-y-0.5 px-2 py-1.5"
                    >
                      <div className="flex items-center justify-between gap-1.5">
                        <div className="flex min-w-0 items-center gap-1.5">
                          <span
                            aria-hidden="true"
                            className="studio-swatch size-3.5 shrink-0 rounded-xs"
                            style={swatchStyle(check.foreground)}
                          />
                          <span
                            aria-hidden="true"
                            className="studio-swatch size-3.5 shrink-0 rounded-xs"
                            style={swatchStyle(check.background)}
                          />
                          <span className="truncate text-2xs font-medium text-foreground">
                            {check.label}
                          </span>
                        </div>
                        <span className="shrink-0 font-mono text-2xs text-destructive">
                          {`${check.ratio}:1`}
                        </span>
                      </div>
                      <p className="truncate font-mono text-3xs text-muted-foreground">
                        {`${check.foreground} / ${check.background}${check.suggestedFg ? ` → ${check.suggestedFg}` : ''}`}
                      </p>
                    </div>
                  ))}
                </div>
              ) : (
                stats.total > 0 && (
                  <p className="text-2xs text-muted-foreground">
                    {t(
                      'perient.studio.audit.allPass',
                      'All checked semantic pairs pass WCAG 2.2 AA contrast.'
                    )}
                  </p>
                )
              )}
              {tokenErrors.map((issue) => (
                <p key={`${issue.code}:${issue.path}`} className="text-2xs text-destructive">
                  {issue.message}
                </p>
              ))}
              <Button
                type="button"
                variant="default"
                size="xs"
                className="w-full"
                disabled={sending}
                onClick={() => void handleSendToAgent()}
              >
                {sentFlash ? <Check /> : <Send />}
                <span>
                  {sentFlash
                    ? t('perient.studio.audit.sentFindings', 'Findings sent')
                    : t('perient.studio.audit.sendFindings', 'Send findings to agent')}
                </span>
              </Button>
            </>
          )}
        </div>
      )}
    </section>
  )
}
