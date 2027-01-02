import { BarChart3, Code2, FileDiff, FileText, Image as ImageIcon, Shapes } from 'lucide-react'
import { buildInlineGenUiSrcDoc, readActiveCerudenTokens } from './InlineGenUiCard'
import type { VisualArtifactItem } from './visual-artifact-model'

const DEFAULT_CHART_BARS: readonly number[] = [38, 62, 48, 84, 72, 92]

function extractPreviewLines(
  text: string | undefined,
  maxLines: number
): readonly { readonly key: string; readonly text: string }[] {
  if (!text) {
    return []
  }
  const counts = new Map<string, number>()
  return text
    .split(/\r?\n/)
    .map((line) => line.trimEnd())
    .filter((line) => line.trim().length > 0)
    .slice(0, maxLines)
    .map((line) => {
      const seen = counts.get(line) ?? 0
      counts.set(line, seen + 1)
      return { key: `${line}:${seen}`, text: line }
    })
}

function ChartThumbnail({ values }: { values?: readonly number[] }): React.JSX.Element {
  const raw = values && values.length > 0 ? values.slice(0, 8) : DEFAULT_CHART_BARS
  const peak = Math.max(...raw.map((v) => Math.abs(v)), 1)
  const bars = raw.map((value, slot) => ({
    key: `bar-${slot}-${value}`,
    pct: Math.max(14, Math.round((Math.abs(value) / peak) * 100))
  }))
  return (
    <div
      data-artifact-thumbnail="chart"
      className="flex h-full w-full flex-col justify-end gap-1 bg-muted/35 px-3 pt-7 pb-2.5"
    >
      <div className="flex h-full items-end gap-1.5">
        {bars.map((bar) => (
          <div key={bar.key} className="flex h-full flex-1 items-end">
            <div className="w-full rounded-t-sm bg-primary/70" style={{ height: `${bar.pct}%` }} />
          </div>
        ))}
      </div>
      <div className="h-px w-full bg-border" />
    </div>
  )
}

function DiffThumbnail({ previewText }: { previewText?: string }): React.JSX.Element {
  const lines = extractPreviewLines(previewText, 3)
  return (
    <div
      data-artifact-thumbnail="diff"
      className="flex h-full w-full flex-col justify-start gap-1 bg-muted/35 px-2.5 pt-7 pb-2 font-mono text-3xs leading-tight"
    >
      {lines.length > 0 ? (
        lines.map((entry) => {
          const added = entry.text.startsWith('+')
          const removed = entry.text.startsWith('-')
          return (
            <div
              key={entry.key}
              className={
                added
                  ? 'truncate rounded-xs bg-status-success-background px-1 py-0.5 text-status-success'
                  : removed
                    ? 'truncate rounded-xs bg-destructive/10 px-1 py-0.5 text-destructive'
                    : 'truncate px-1 py-0.5 text-muted-foreground'
              }
            >
              {entry.text}
            </div>
          )
        })
      ) : (
        <>
          <div className="h-2 w-4/5 rounded-xs bg-destructive/20" />
          <div className="h-2 w-11/12 rounded-xs bg-status-success/25" />
          <div className="h-2 w-3/4 rounded-xs bg-status-success/20" />
          <div className="h-2 w-2/3 rounded-xs bg-muted-foreground/15" />
        </>
      )}
    </div>
  )
}

function MarkdownThumbnail({ previewText }: { previewText?: string }): React.JSX.Element {
  const lines = extractPreviewLines(previewText, 3)
  return (
    <div
      data-artifact-thumbnail="markdown"
      className="flex h-full w-full flex-col justify-start gap-1 bg-background/90 px-2.5 pt-7 pb-2 text-3xs text-muted-foreground"
    >
      {lines.length > 0 ? (
        lines.map((entry, pos) => (
          <p
            key={entry.key}
            className={
              pos === 0 ? 'truncate font-semibold text-foreground' : 'truncate leading-snug'
            }
          >
            {entry.text.replace(/^#+\s*/, '')}
          </p>
        ))
      ) : (
        <>
          <div className="h-2 w-2/3 rounded-full bg-foreground/20" />
          <div className="h-1.5 w-full rounded-full bg-muted-foreground/20" />
          <div className="h-1.5 w-5/6 rounded-full bg-muted-foreground/15" />
          <div className="h-1.5 w-3/4 rounded-full bg-muted-foreground/15" />
        </>
      )}
    </div>
  )
}

function HtmlOrSvgThumbnail({ item }: { item: VisualArtifactItem }): React.JSX.Element {
  if (item.inlineHtml || item.inlineSvg) {
    const { tokens, colorScheme } = readActiveCerudenTokens()
    const srcDoc = buildInlineGenUiSrcDoc({
      html: item.inlineHtml,
      svg: item.inlineSvg,
      title: item.title,
      tokens,
      colorScheme
    })
    return (
      <iframe
        title={item.title}
        sandbox=""
        srcDoc={srcDoc}
        tabIndex={-1}
        data-artifact-thumbnail={item.kind}
        className="pointer-events-none h-full w-full border-0 bg-background"
      />
    )
  }
  const Icon = item.kind === 'svg' ? Shapes : Code2
  return (
    <div
      data-artifact-thumbnail={item.kind}
      className="flex h-full w-full flex-col justify-between bg-muted/30 p-2.5"
    >
      <div className="flex items-center gap-1">
        <span className="size-1.5 rounded-full bg-muted-foreground/30" />
        <span className="size-1.5 rounded-full bg-muted-foreground/25" />
        <span className="size-1.5 rounded-full bg-muted-foreground/20" />
      </div>
      <div className="flex items-center justify-center py-1 text-muted-foreground/60">
        <Icon aria-hidden className="size-6 stroke-[1.5]" />
      </div>
      <div className="h-1.5 w-1/2 rounded-full bg-muted-foreground/15" />
    </div>
  )
}

/** Rich, safe thumbnail preview tailored to HTML, SVG, image, chart, markdown, and diff artifacts. */
export function VisualArtifactThumbnail({ item }: { item: VisualArtifactItem }): React.JSX.Element {
  if (item.kind === 'image') {
    const src = item.thumbnailUrl ?? item.shareUrl
    return src ? (
      <img
        src={src}
        alt={item.title}
        loading="lazy"
        data-artifact-thumbnail="image"
        className="h-full w-full object-cover"
      />
    ) : (
      <div
        data-artifact-thumbnail="image"
        className="flex h-full w-full items-center justify-center bg-muted/35 text-muted-foreground/60"
      >
        <ImageIcon aria-hidden className="size-6 stroke-[1.5]" />
      </div>
    )
  }
  if (item.kind === 'chart') {
    return <ChartThumbnail values={item.chartValues} />
  }
  if (item.kind === 'diff') {
    return <DiffThumbnail previewText={item.previewText} />
  }
  if (item.kind === 'markdown') {
    return <MarkdownThumbnail previewText={item.previewText} />
  }
  return <HtmlOrSvgThumbnail item={item} />
}

export function VisualArtifactKindIcon({
  kind
}: {
  kind: VisualArtifactItem['kind']
}): React.JSX.Element {
  if (kind === 'image') {
    return <ImageIcon aria-hidden className="size-2.5" />
  }
  if (kind === 'svg') {
    return <Shapes aria-hidden className="size-2.5" />
  }
  if (kind === 'chart') {
    return <BarChart3 aria-hidden className="size-2.5" />
  }
  if (kind === 'diff') {
    return <FileDiff aria-hidden className="size-2.5" />
  }
  if (kind === 'markdown') {
    return <FileText aria-hidden className="size-2.5" />
  }
  return <Code2 aria-hidden className="size-2.5" />
}
