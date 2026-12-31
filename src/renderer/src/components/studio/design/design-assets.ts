import geistUrl from '../../../assets/fonts/Geist-Variable.woff2?url'
import dusk from '../../../assets/walls/dusk.webp?url'
import ember from '../../../assets/walls/ember.webp?url'
import gold from '../../../assets/walls/gold.webp?url'
import pine from '../../../assets/walls/pine.webp?url'
import rose from '../../../assets/walls/rose.webp?url'
import sky from '../../../assets/walls/sky.webp?url'
import {
  DESIGN_FONT_STACKS,
  DESIGN_FONT_WEIGHTS,
  type MeasureLine
} from '../../../../../shared/studio/design/design-markup'

export const DESIGN_PICTURES = { sky, dusk, rose, ember, gold, pine }

const LONGEST_SIDE = 1600
const MEASURE_SIZE = 100
const LETTER_SPACING = -0.045

let measuring: CanvasRenderingContext2D | null = null

export const measureDesignLine: MeasureLine = (line, typeface) => {
  measuring ??= document.createElement('canvas').getContext('2d')
  if (!measuring) {
    return line.length * 0.6
  }
  measuring.font = `${DESIGN_FONT_WEIGHTS[typeface]} ${MEASURE_SIZE}px ${DESIGN_FONT_STACKS[typeface]}`
  // The last letter overhangs its box a little, so the fit keeps a sliver spare.
  return measuring.measureText(line).width / MEASURE_SIZE + line.length * LETTER_SPACING + 0.06
}

function readAsDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.addEventListener('load', () => resolve(String(reader.result)))
    reader.addEventListener('error', () => reject(reader.error))
    reader.readAsDataURL(blob)
  })
}

let fontCss: Promise<string> | null = null

/** The app's font carried inside the design, since a PNG cannot load it. */
export function loadDesignFontCss(): Promise<string> {
  fontCss ??= fetch(geistUrl)
    .then((response) => response.blob())
    .then(readAsDataUrl)
    .then(
      (url) => `@font-face{font-family:'Geist';font-weight:100 900;src:url(${url}) format('woff2')}`
    )
    .catch(() => '')
  return fontCss
}

/** Shrinks a picture and turns it into a data: URL, so saved designs stay small and whole. */
export async function pictureToDataUrl(source: Blob | string): Promise<string> {
  const blob = typeof source === 'string' ? await (await fetch(source)).blob() : source
  const bitmap = await createImageBitmap(blob)
  const scale = Math.min(1, LONGEST_SIDE / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bitmap.width * scale)
  canvas.height = Math.round(bitmap.height * scale)
  canvas.getContext('2d')?.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()
  return canvas.toDataURL('image/webp', 0.86)
}
