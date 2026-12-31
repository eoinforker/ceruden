import type { RefObject } from 'react'
import { RotateCw, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { LoadingSpinner } from '@/components/ui/LoadingSpinner'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import { getBrowserViewportPreset } from '../../../../../shared/browser/guest-lifecycle/browser-viewport-presets'
import {
  COMPARED_PAGE_SIZES,
  type ComparedPageSize
} from '../../../../../shared/browser/page-sizes/compared-page-sizes'
import type { BrowserViewportPresetId } from '../../../../../shared/browser/workspaces/browser-workspace-types'
import { applyBrowserViewportPreset } from '../assemble-chrome/viewport/browser-viewport-preset-apply'
import { setComparedPage, useIsPageCompared } from './compared-page-store'
import { usePageSizePictures, type PageSizePictures } from './use-page-size-pictures'

const COLUMN: Record<ComparedPageSize, string> = {
  'mobile-m': 'flex-[2]',
  tablet: 'flex-[3]',
  'laptop-l': 'flex-[5]'
}

type ComparePageSizesProps = {
  browserPageId: string
  viewportPresetId: BrowserViewportPresetId | null
  webviewRef: RefObject<Electron.WebviewTag | null>
}

export function ComparePageSizes(props: ComparePageSizesProps): React.JSX.Element | null {
  return useIsPageCompared(props.browserPageId) ? <OpenComparison {...props} /> : null
}

function OpenComparison({
  browserPageId,
  viewportPresetId,
  webviewRef
}: ComparePageSizesProps): React.JSX.Element {
  const { pictures, busy, refresh } = usePageSizePictures(
    browserPageId,
    viewportPresetId,
    webviewRef
  )
  return (
    <ComparePageSizesView
      pictures={pictures}
      busy={busy}
      onRefresh={refresh}
      onClose={() => setComparedPage(null)}
      onOpen={(size) => {
        setComparedPage(null)
        applyBrowserViewportPreset(browserPageId, size)
      }}
    />
  )
}

export function ComparePageSizesView({
  pictures,
  busy,
  onRefresh,
  onClose,
  onOpen
}: {
  pictures: PageSizePictures
  busy: boolean
  onRefresh: () => void
  onClose: () => void
  onOpen: (size: ComparedPageSize) => void
}): React.JSX.Element {
  const t = useTranslate()
  const names: Record<ComparedPageSize, string> = {
    'mobile-m': t('browser.compareSizes.phone', 'Phone'),
    tablet: t('browser.compareSizes.tablet', 'Tablet'),
    'laptop-l': t('browser.compareSizes.desktop', 'Desktop')
  }
  return (
    // One pixel short: Chromium stops drawing a page that is fully covered, and then nothing can picture it.
    <section
      aria-label={t('browser.compareSizes.title', 'Compare sizes')}
      aria-busy={busy}
      className="absolute inset-0 bottom-px z-40 flex flex-col bg-background"
    >
      <header className="flex shrink-0 items-center gap-1 border-b border-border py-1.5 pr-2 pl-4">
        <h2 className="flex-1 text-xs font-medium">
          {t('browser.compareSizes.title', 'Compare sizes')}
        </h2>
        <Button size="xs" variant="ghost" disabled={busy} onClick={onRefresh}>
          {busy ? <LoadingSpinner className="size-3" /> : <RotateCw />}
          {t('browser.compareSizes.refresh', 'Refresh')}
        </Button>
        <Button
          size="icon-xs"
          variant="ghost"
          aria-label={t('browser.compareSizes.close', 'Close')}
          onClick={onClose}
        >
          <X />
        </Button>
      </header>
      <div className="flex min-h-0 flex-1 items-stretch gap-4 p-4">
        {COMPARED_PAGE_SIZES.map((size) => {
          const preset = getBrowserViewportPreset(size)!
          const picture = pictures[size]
          return (
            <figure key={size} className={cn('flex min-w-0 flex-col gap-2', COLUMN[size])}>
              <figcaption className="flex shrink-0 items-baseline gap-2 text-xs">
                <span className="font-medium">{names[size]}</span>
                <span className="min-w-0 truncate text-muted-foreground tabular-nums">
                  {preset.width} × {preset.height}
                </span>
              </figcaption>
              <div className="scrollbar-sleek min-h-0 overflow-y-auto rounded-lg border border-border bg-muted">
                {picture ? (
                  <button
                    type="button"
                    title={t('browser.compareSizes.open', 'Use this size')}
                    className="block w-full cursor-pointer outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:ring-inset"
                    onClick={() => onOpen(size)}
                  >
                    <img src={picture} alt={names[size]} className="block w-full" />
                  </button>
                ) : (
                  <p className="p-3 text-xs text-muted-foreground">
                    {picture === null
                      ? t('browser.compareSizes.failed', "Couldn't picture the page at this size.")
                      : t('browser.compareSizes.waiting', 'Taking a picture…')}
                  </p>
                )}
              </div>
            </figure>
          )
        })}
      </div>
    </section>
  )
}
