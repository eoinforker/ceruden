import {
  ownBackgroundUrl,
  type OwnBackground,
  type OwnBackgroundFailure
} from '../../../../../shared/appearance/own-background'

// A 4K window's worth; a phone photo decoded at full size would hold about 190 MB.
const IMAGE_MAX_SIDE = 2560
const VIDEO_PROBE_MS = 10_000

export type OwnBackgroundChoice = Pick<OwnBackground, 'fileName' | 'kind' | 'label'>

async function shrinkToWebp(bytes: ArrayBuffer): Promise<ArrayBuffer> {
  const bitmap = await createImageBitmap(new Blob([bytes]))
  try {
    const scale = Math.min(1, IMAGE_MAX_SIDE / Math.max(bitmap.width, bitmap.height))
    const canvas = new OffscreenCanvas(
      Math.max(1, Math.round(bitmap.width * scale)),
      Math.max(1, Math.round(bitmap.height * scale))
    )
    const context = canvas.getContext('2d')
    if (!context) {
      throw new Error('No 2D canvas')
    }
    context.imageSmoothingQuality = 'high'
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    const blob = await canvas.convertToBlob({ type: 'image/webp', quality: 0.86 })
    return await blob.arrayBuffer()
  } finally {
    bitmap.close()
  }
}

/** iPhone clips are often HEVC, which many computers cannot play: find out before showing nothing. */
function canPlay(url: string): Promise<boolean> {
  return new Promise((resolve) => {
    const video = document.createElement('video')
    const settle = (playable: boolean): void => {
      window.clearTimeout(timer)
      video.onloadeddata = null
      video.onerror = null
      video.removeAttribute('src')
      video.load()
      resolve(playable)
    }
    const timer = window.setTimeout(() => settle(false), VIDEO_PROBE_MS)
    video.muted = true
    video.preload = 'auto'
    video.onloadeddata = () => settle(video.videoWidth > 0)
    video.onerror = () => settle(false)
    video.src = url
  })
}

export async function chooseOwnBackground(): Promise<
  OwnBackgroundChoice | { failed: OwnBackgroundFailure } | null
> {
  const pick = await window.api.ownBackground.pick()
  if (!pick || 'failed' in pick) {
    return pick
  }
  if (pick.kind === 'video') {
    if (await canPlay(ownBackgroundUrl(pick.fileName))) {
      return pick
    }
    await window.api.ownBackground.discard(pick.fileName)
    return { failed: 'unreadable' }
  }
  try {
    const fileName = await window.api.ownBackground.saveImage(await shrinkToWebp(pick.bytes))
    return { kind: 'image', fileName, label: pick.label }
  } catch {
    return { failed: 'unreadable' }
  }
}
