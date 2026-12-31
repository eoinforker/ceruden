import { buildDesignMarkup } from '../../../../../shared/studio/design/design-markup'
import type { DesignRecipe } from '../../../../../shared/studio/design/design-recipe'
import { loadDesignFontCss, measureDesignLine } from './design-assets'

const fileName = (recipe: DesignRecipe): string =>
  recipe.headline
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 48) || 'design'

function designDocument(recipe: DesignRecipe, fontCss: string): string {
  const { html, css } = buildDesignMarkup(recipe, measureDesignLine)
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><style>${fontCss}${css}</style></head><body>${html}</body></html>`
}

export async function renderDesignPng(recipe: DesignRecipe, scale: number): Promise<Blob> {
  const { width, height } = buildDesignMarkup(recipe, measureDesignLine)
  const parsed = new DOMParser().parseFromString(
    designDocument(recipe, await loadDesignFontCss()),
    'text/html'
  )
  const markup = new XMLSerializer().serializeToString(parsed.documentElement)
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width * scale}" height="${height * scale}" viewBox="0 0 ${width} ${height}"><foreignObject width="${width}" height="${height}">${markup}</foreignObject></svg>`
  const image = new Image()
  image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
  await image.decode()
  const canvas = document.createElement('canvas')
  canvas.width = width * scale
  canvas.height = height * scale
  const context = canvas.getContext('2d')
  if (!context) {
    throw new Error('No canvas to draw on')
  }
  // The first draw can come before the pictures inside the document have decoded.
  context.drawImage(image, 0, 0)
  await new Promise((resolve) => setTimeout(resolve, 120))
  context.drawImage(image, 0, 0)
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('Empty picture'))),
      'image/png'
    )
  })
}

export async function downloadDesignPng(recipe: DesignRecipe, scale: number): Promise<string> {
  const url = URL.createObjectURL(await renderDesignPng(recipe, scale))
  const link = document.createElement('a')
  link.href = url
  link.download = `${fileName(recipe)}${scale === 1 ? '' : `@${scale}x`}.png`
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 30_000)
  return link.download
}
