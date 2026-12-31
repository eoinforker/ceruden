import type { ArtifactListItem } from '../../../../shared/artifacts/artifacts'
import { translate } from '@/i18n/i18n'
import type { Translate } from '@/i18n/use-translate'
import { formatUiRelativeTime } from '@/i18n/relative-time-format'
import { artifactName } from './artifact-display-labels'

export const VISUAL_ARTIFACT_KINDS = ['html', 'svg', 'image', 'chart', 'markdown', 'diff'] as const

export type VisualArtifactKind = (typeof VISUAL_ARTIFACT_KINDS)[number]

export type VisualArtifactItem = {
  readonly id: string
  readonly slug: string
  readonly title: string
  readonly kind: VisualArtifactKind
  readonly updatedAt: string
  readonly shareUrl?: string
  readonly thumbnailUrl?: string
  readonly inlineHtml?: string
  readonly inlineSvg?: string
  readonly previewText?: string
  readonly chartValues?: readonly number[]
  readonly fileName?: string
  readonly sourceItem?: ArtifactListItem
}

const IMAGE_EXT = /\.(?:png|jpe?g|webp|gif|avif|bmp)$/i
const SVG_EXT = /\.svg$/i
const MARKDOWN_EXT = /\.(?:md|mdx|markdown)$/i
const DIFF_EXT = /\.(?:diff|patch)$/i
const CHART_HINT = /\b(?:chart|graph|metrics|telemetry|funnel|breakdown|sparkline)\b/i

export function inferVisualArtifactKind(
  sourceContentType: string,
  fileName?: string | null,
  title?: string | null
): VisualArtifactKind {
  const mime = sourceContentType.toLowerCase().trim()
  const name = (fileName ?? '').trim()
  const heading = (title ?? '').trim()

  if (mime === 'image/svg+xml' || SVG_EXT.test(name)) {
    return 'svg'
  }
  if (mime.startsWith('image/') || IMAGE_EXT.test(name)) {
    return 'image'
  }
  if (mime === 'text/x-diff' || mime === 'text/x-patch' || DIFF_EXT.test(name)) {
    return 'diff'
  }
  if (
    mime === 'application/vnd.ceruden.chart+json' ||
    mime.includes('chart') ||
    CHART_HINT.test(name) ||
    CHART_HINT.test(heading)
  ) {
    return 'chart'
  }
  if (mime === 'text/markdown' || MARKDOWN_EXT.test(name)) {
    return 'markdown'
  }
  return 'html'
}

export function toVisualArtifactItem(item: ArtifactListItem): VisualArtifactItem {
  const title = artifactName(item)
  return {
    id: `cloud:${item.artifact.slug}`,
    slug: item.artifact.slug,
    title,
    kind: inferVisualArtifactKind(
      item.artifact.sourceContentType,
      item.artifact.originalFileName,
      item.artifact.title
    ),
    updatedAt: item.artifact.updatedAt,
    shareUrl: item.shareUrl,
    fileName: item.artifact.originalFileName ?? undefined,
    sourceItem: item
  }
}

export function visualArtifactKindLabel(
  kind: VisualArtifactKind,
  t: Translate = translate
): string {
  switch (kind) {
    case 'html':
      return t('artifacts.gallery.kind.html', 'HTML')
    case 'svg':
      return t('artifacts.gallery.kind.svg', 'SVG')
    case 'image':
      return t('artifacts.gallery.kind.image', 'Image')
    case 'chart':
      return t('artifacts.gallery.kind.chart', 'Chart')
    case 'markdown':
      return t('artifacts.gallery.kind.markdown', 'Markdown')
    case 'diff':
      return t('artifacts.gallery.kind.diff', 'Diff')
  }
}

export function formatVisualArtifactRelativeTime(
  updatedAt: string,
  nowMs: number,
  t: Translate = translate,
  intlLocale?: string
): string {
  const parsed = Date.parse(updatedAt)
  if (Number.isNaN(parsed)) {
    return t('auto.components.artifacts.updatedRecently', 'recently')
  }
  return formatUiRelativeTime(parsed - nowMs, intlLocale)
}

export function filterVisualArtifacts(
  items: readonly VisualArtifactItem[],
  query: string,
  kind: VisualArtifactKind | 'all'
): readonly VisualArtifactItem[] {
  const needle = query.trim().toLowerCase()
  return items.filter((item) => {
    if (kind !== 'all' && item.kind !== kind) {
      return false
    }
    if (!needle) {
      return true
    }
    return (
      item.title.toLowerCase().includes(needle) ||
      item.slug.toLowerCase().includes(needle) ||
      (item.fileName?.toLowerCase().includes(needle) ?? false) ||
      item.kind.includes(needle)
    )
  })
}

export function mergeVisualArtifacts(
  generated: readonly VisualArtifactItem[],
  cloud: readonly ArtifactListItem[]
): readonly VisualArtifactItem[] {
  const seen = new Set<string>()
  const merged: VisualArtifactItem[] = []
  for (const item of generated) {
    if (!seen.has(item.slug)) {
      seen.add(item.slug)
      merged.push(item)
    }
  }
  for (const cloudItem of cloud) {
    if (!seen.has(cloudItem.artifact.slug)) {
      seen.add(cloudItem.artifact.slug)
      merged.push(toVisualArtifactItem(cloudItem))
    }
  }
  return merged.toSorted((a, b) => {
    const aMs = Date.parse(a.updatedAt)
    const bMs = Date.parse(b.updatedAt)
    if (Number.isNaN(aMs) && Number.isNaN(bMs)) {
      return 0
    }
    if (Number.isNaN(aMs)) {
      return 1
    }
    if (Number.isNaN(bMs)) {
      return -1
    }
    return bMs - aMs
  })
}
