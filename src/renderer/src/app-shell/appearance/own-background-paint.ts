import { ownBackgroundUrl, readOwnBackground } from '../../../../shared/appearance/own-background'
import { isWebClientLocation } from '@/app-shell/platform/web-client-location'
import type { BackgroundPaint } from './theme-background'

export function ownBackgroundPaint(setting: unknown): BackgroundPaint | null {
  // A browser client reads this computer's settings but cannot reach its files.
  const background = isWebClientLocation() ? null : readOwnBackground(setting)
  if (!background) {
    return null
  }
  const url = ownBackgroundUrl(background.fileName)
  return background.kind === 'image' ? { url, own: true } : { videoUrl: url, own: true }
}
