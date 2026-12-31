import type { DesignPalette } from '../../../../../shared/studio/design/design-recipe'

const READ_PAGE_COLORS = `(() => {
  const body = getComputedStyle(document.body)
  const root = getComputedStyle(document.documentElement)
  const clear = (color) => /^rgba\\(.*, 0\\)$|^transparent$/.test(color)
  const seen = new Map()
  for (const node of [...document.querySelectorAll('button,a,[role=button],h1,h2,input[type=submit],svg')].slice(0, 400)) {
    const style = getComputedStyle(node)
    for (const color of [style.backgroundColor, style.color, style.fill]) {
      if (color && !clear(color)) seen.set(color, (seen.get(color) || 0) + 1)
    }
  }
  return {
    paper: clear(body.backgroundColor) ? (clear(root.backgroundColor) ? 'rgb(255, 255, 255)' : root.backgroundColor) : body.backgroundColor,
    ink: body.color,
    others: [...seen].sort((a, b) => b[1] - a[1]).map(([color]) => color).slice(0, 40)
  }
})()`

function readRgb(color: string): [number, number, number] {
  const context = document.createElement('canvas').getContext('2d', { willReadFrequently: true })
  if (!context) {
    return [0, 0, 0]
  }
  context.fillStyle = color
  context.fillRect(0, 0, 1, 1)
  const [r, g, b] = context.getImageData(0, 0, 1, 1).data
  return [r, g, b]
}

const toHex = (rgb: readonly number[]): string =>
  `#${rgb.map((part) => part.toString(16).padStart(2, '0')).join('')}`

/** Paper, ink and the most vivid control color of the page open in the browser. */
export async function readPagePalette(
  webview: Pick<Electron.WebviewTag, 'executeJavaScript'>
): Promise<DesignPalette> {
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: colors are re-read through a canvas, which ignores anything that is not one.
  const page = (await webview.executeJavaScript(READ_PAGE_COLORS)) as {
    paper: unknown
    ink: unknown
    others: unknown
  }
  const others = Array.isArray(page.others) ? page.others.map(String) : []
  const vivid = (rgb: readonly number[]): number => Math.max(...rgb) - Math.min(...rgb)
  const ink = readRgb(String(page.ink))
  const accent = others
    .map(readRgb)
    .reduce((best, rgb) => (vivid(rgb) > vivid(best) ? rgb : best), ink)
  return {
    id: 'page',
    paper: toHex(readRgb(String(page.paper))),
    ink: toHex(ink),
    accent: toHex(accent)
  }
}
