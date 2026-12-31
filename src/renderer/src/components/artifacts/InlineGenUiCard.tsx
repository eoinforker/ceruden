import { useCallback, useEffect, useMemo, useState } from 'react'
import { Check, Code2, Copy, Maximize2, Minimize2, Sparkles } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'

export const CERUDEN_GENUI_TOKEN_NAMES = [
  '--background',
  '--foreground',
  '--card',
  '--card-foreground',
  '--popover',
  '--popover-foreground',
  '--primary',
  '--primary-foreground',
  '--secondary',
  '--secondary-foreground',
  '--muted',
  '--muted-foreground',
  '--accent',
  '--accent-foreground',
  '--border',
  '--destructive',
  '--status-success',
  '--status-warning',
  '--font-sans',
  '--font-mono',
  '--radius'
] as const

export type CerudenGenUiTokenMap = Partial<
  Record<(typeof CERUDEN_GENUI_TOKEN_NAMES)[number], string>
>

export type BuildInlineGenUiSrcDocArgs = {
  readonly html?: string
  readonly svg?: string
  readonly title?: string
  readonly tokens: CerudenGenUiTokenMap
  readonly colorScheme?: 'light' | 'dark'
}

function sanitizeCssValue(value: string): string {
  return value.replaceAll(/[<>;{}]/g, '').trim()
}

function escapeHtmlAttr(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('"', '&quot;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
}

export function readActiveCerudenTokens(target?: Element | null): {
  readonly tokens: CerudenGenUiTokenMap
  readonly colorScheme: 'light' | 'dark'
} {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return { tokens: {}, colorScheme: 'light' }
  }
  const host =
    target ?? document.querySelector('[data-workspace-shell-content]') ?? document.documentElement
  const computed = window.getComputedStyle(host)
  const tokens: CerudenGenUiTokenMap = {}
  for (const name of CERUDEN_GENUI_TOKEN_NAMES) {
    const raw = computed.getPropertyValue(name).trim()
    if (raw) {
      tokens[name] = raw
    }
  }
  const schemeRaw =
    computed.colorScheme || (document.documentElement.classList.contains('dark') ? 'dark' : 'light')
  const colorScheme: 'light' | 'dark' = schemeRaw.includes('dark') ? 'dark' : 'light'
  return { tokens, colorScheme }
}

export function buildInlineGenUiSrcDoc({
  html,
  svg,
  title,
  tokens,
  colorScheme = 'light'
}: BuildInlineGenUiSrcDocArgs): string {
  const cssVars = CERUDEN_GENUI_TOKEN_NAMES.flatMap((name) => {
    const val = tokens[name]
    if (!val) {
      return []
    }
    const safe = sanitizeCssValue(val)
    return safe ? [`  ${name}: ${safe};`] : []
  }).join('\n')

  const bodyContent = svg ? `<div class="ceruden-genui-svg">${svg}</div>` : (html ?? '')
  const safeTitle = escapeHtmlAttr(title ?? 'Ceruden Inline Preview')

  return [
    '<!doctype html>',
    `<html lang="en" data-ceruden-scheme="${colorScheme}">`,
    '<head>',
    '<meta charset="utf-8" />',
    `<title>${safeTitle}</title>`,
    '<style>',
    ':root {',
    `  color-scheme: ${colorScheme};`,
    cssVars,
    '}',
    '*, *::before, *::after { box-sizing: border-box; }',
    'html, body {',
    '  margin: 0;',
    '  padding: 12px;',
    '  background: var(--background, Canvas);',
    '  color: var(--foreground, CanvasText);',
    '  font-family: var(--font-sans, system-ui, sans-serif);',
    '  font-size: 13px;',
    '  line-height: 1.5;',
    '}',
    '.ceruden-genui-svg { display: flex; justify-content: center; align-items: center; }',
    '.ceruden-genui-svg svg { max-width: 100%; height: auto; }',
    '</style>',
    '</head>',
    `<body>${bodyContent}</body>`,
    '</html>'
  ].join('\n')
}

export type InlineGenUiCardProps = {
  readonly html?: string
  readonly svg?: string
  readonly title?: string
  readonly subtitle?: string
  readonly height?: number
  readonly className?: string
  readonly headerActions?: React.ReactNode
}

export function InlineGenUiCard({
  html,
  svg,
  title,
  subtitle,
  height = 280,
  className,
  headerActions
}: InlineGenUiCardProps): React.JSX.Element {
  const t = useTranslate()
  const [expanded, setExpanded] = useState(false)
  const [showSource, setShowSource] = useState(false)
  const [copied, setCopied] = useState(false)
  const [themeSnapshot, setThemeSnapshot] = useState(() => readActiveCerudenTokens())

  useEffect(() => {
    if (typeof MutationObserver === 'undefined' || typeof document === 'undefined') {
      return
    }
    const refresh = (): void => {
      setThemeSnapshot(readActiveCerudenTokens())
    }
    const observer = new MutationObserver(refresh)
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['class', 'style', 'data-theme', 'data-ceruden-atmosphere']
    })
    return () => observer.disconnect()
  }, [])

  const rawSource = svg ?? html ?? ''
  const srcDoc = useMemo(
    () =>
      buildInlineGenUiSrcDoc({
        html,
        svg,
        title,
        tokens: themeSnapshot.tokens,
        colorScheme: themeSnapshot.colorScheme
      }),
    [html, svg, themeSnapshot.colorScheme, themeSnapshot.tokens, title]
  )

  useEffect(() => {
    if (!copied) {
      return
    }
    const timer = window.setTimeout(() => setCopied(false), 1600)
    return () => window.clearTimeout(timer)
  }, [copied])

  const handleCopySource = useCallback(async (): Promise<void> => {
    if (!rawSource || typeof navigator === 'undefined' || !navigator.clipboard) {
      return
    }
    try {
      await navigator.clipboard.writeText(rawSource)
      setCopied(true)
    } catch {
      // Ignore clipboard denials when unfocused.
    }
  }, [rawSource])

  return (
    <section
      data-ceruden-inline-genui=""
      className={cn(
        'flex min-h-0 flex-col overflow-hidden rounded-xl border border-border bg-card text-card-foreground shadow-xs',
        className
      )}
    >
      <header className="flex items-center justify-between gap-2 border-b border-border bg-muted/40 px-3 py-2">
        <div className="flex min-w-0 items-center gap-2">
          <Sparkles className="size-3.5 shrink-0 text-primary" />
          <div className="min-w-0">
            <p className="truncate text-xs font-medium text-foreground">
              {title ?? t('ceruden.genui.defaultTitle', 'Interactive preview')}
            </p>
            {subtitle ? (
              <p className="truncate text-2xs text-muted-foreground">{subtitle}</p>
            ) : null}
          </div>
          <Badge variant="compactMuted">
            {svg ? t('ceruden.genui.svgBadge', 'SVG') : t('ceruden.genui.htmlBadge', 'HTML')}
          </Badge>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          {headerActions}
          <Button
            type="button"
            variant="ghost-muted"
            size="icon-xs"
            aria-label={t('ceruden.genui.toggleSource', 'Toggle source')}
            onClick={() => setShowSource((curr) => !curr)}
          >
            <Code2 />
          </Button>
          <Button
            type="button"
            variant="ghost-muted"
            size="icon-xs"
            aria-label={t('ceruden.genui.copySource', 'Copy markup')}
            onClick={() => void handleCopySource()}
          >
            {copied ? <Check /> : <Copy />}
          </Button>
          <Button
            type="button"
            variant="ghost-muted"
            size="icon-xs"
            aria-label={
              expanded
                ? t('ceruden.genui.collapse', 'Collapse preview')
                : t('ceruden.genui.expand', 'Expand preview')
            }
            onClick={() => setExpanded((curr) => !curr)}
          >
            {expanded ? <Minimize2 /> : <Maximize2 />}
          </Button>
        </div>
      </header>

      {showSource ? (
        <pre className="scrollbar-sleek max-h-64 overflow-auto bg-background p-3 font-mono text-2xs text-foreground">
          <code>{rawSource}</code>
        </pre>
      ) : (
        <iframe
          title={title ?? t('ceruden.genui.iframeTitle', 'Sandboxed interactive artifact')}
          sandbox="allow-scripts"
          srcDoc={srcDoc}
          style={{ height: expanded ? Math.max(height * 1.75, 480) : height }}
          className="w-full border-0 bg-background"
        />
      )}
    </section>
  )
}
