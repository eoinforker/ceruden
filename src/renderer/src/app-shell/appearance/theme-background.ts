import type { PluginThemeBackground } from '../../../../shared/plugins/artifacts/plugin-theme-background'
import { useThemeBackgroundStore } from '@/store/appearance/theme-background'
import { syncWindowMaterialWithThemeBackground } from './window-material-runtime'

/** A theme's background, or the person's own, which may be a video with no still. */
export type BackgroundPaint = Omit<PluginThemeBackground, 'url'> & { url?: string; own?: boolean }

const SIZE: Record<
  NonNullable<PluginThemeBackground['size']>,
  [size: string, repeat: string, videoFit: string]
> = {
  cover: ['cover', 'no-repeat', 'cover'],
  contain: ['contain', 'no-repeat', 'contain'],
  // A video cannot tile; it covers like the default.
  tile: ['auto', 'repeat', 'cover']
}

const PROPERTIES = [
  '--ceruden-theme-background-image',
  '--ceruden-theme-background-size',
  '--ceruden-theme-background-repeat',
  '--ceruden-theme-background-video-fit',
  '--ceruden-theme-background-position',
  '--ceruden-theme-background-opacity',
  '--ceruden-theme-background-surface-opacity'
] as const

/** Paints (or clears) the theme's image as the body's static background layer; see main.css.
 *  Its video, if any, layers over it (theme-background-video.ts). `surfaceOpacity` is Background
 *  Opacity, which chats over the image paint at too. */
export function applyThemeBackground(
  background: BackgroundPaint | null | undefined,
  surfaceOpacity = 1,
  root: HTMLElement = document.documentElement
): void {
  if (!background) {
    for (const property of PROPERTIES) {
      root.style.removeProperty(property)
    }
    delete root.dataset.themeBackground
    useThemeBackgroundStore.setState({ active: false })
    syncWindowMaterialWithThemeBackground(false)
    return
  }
  const [size, repeat, videoFit] = SIZE[background.size ?? 'cover']
  // Why JSON quoting: URLs are built by main or from a checked file name, and a quoted CSS string cannot break out.
  root.style.setProperty(
    '--ceruden-theme-background-image',
    background.url ? `url(${JSON.stringify(background.url)})` : 'none'
  )
  root.style.setProperty('--ceruden-theme-background-size', size)
  root.style.setProperty('--ceruden-theme-background-repeat', repeat)
  root.style.setProperty('--ceruden-theme-background-video-fit', videoFit)
  root.style.setProperty('--ceruden-theme-background-position', background.position ?? 'center')
  root.style.setProperty('--ceruden-theme-background-opacity', String(background.opacity ?? 1))
  root.style.setProperty('--ceruden-theme-background-surface-opacity', String(surfaceOpacity))
  root.dataset.themeBackground = ''
  useThemeBackgroundStore.setState({ active: true })
  syncWindowMaterialWithThemeBackground(true)
}
