import { DESIGN_LAYOUTS, type DesignBox, type DesignHeadline } from './design-layouts'
import {
  DESIGN_FORMATS,
  type DesignPalette,
  type DesignRecipe,
  type DesignTreatment,
  type DesignTypeface
} from './design-recipe'

/** Width of a line in ems, for the face the design will be drawn in. */
export type MeasureLine = (line: string, typeface: DesignTypeface) => number

export const DESIGN_FONT_STACKS: Record<DesignTypeface, string> = {
  grotesk: "'Geist', 'Helvetica Neue', Helvetica, Arial, sans-serif",
  serif: "'Iowan Old Style', 'Palatino Linotype', Palatino, Georgia, serif",
  mono: "ui-monospace, 'SF Mono', Menlo, Consolas, monospace"
}
export const DESIGN_FONT_WEIGHTS: Record<DesignTypeface, number> = {
  grotesk: 650,
  serif: 500,
  mono: 600
}
const LINE_HEIGHT = 0.92

const escapeHtml = (raw: string): string =>
  raw.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

const lines = (raw: string): string => escapeHtml(raw.trim()).split('\n').join('<br>')

function wrapWords(
  words: readonly string[],
  count: number,
  width: (line: string) => number
): string[] {
  let limit = Math.max(...words.map(width), width(words.join(' ')) / count)
  for (;;) {
    const rows: string[] = []
    for (const word of words) {
      const joined = rows.length > 0 ? `${rows.at(-1)} ${word}` : word
      if (rows.length > 0 && width(joined) <= limit) {
        rows[rows.length - 1] = joined
      } else {
        rows.push(word)
      }
    }
    if (rows.length <= count) {
      return rows
    }
    limit *= 1.05
  }
}

/** The largest size, and the line breaks, at which the headline fills its box. */
export function fitHeadline(
  text: string,
  boxWidth: number,
  boxHeight: number,
  width: (line: string) => number
): { rows: string[]; size: number } {
  const typed = text.trim() || ' '
  const words = typed.split(/\s+/).filter(Boolean)
  const options = typed.includes('\n')
    ? [typed.split('\n').map((row) => row.trim() || ' ')]
    : Array.from({ length: Math.min(6, Math.max(1, words.length)) }, (_, index) =>
        wrapWords(words.length > 0 ? words : [' '], index + 1, width)
      )
  return options
    .map((rows) => ({
      rows,
      size: Math.floor(
        Math.min(
          boxWidth / Math.max(0.1, ...rows.map(width)),
          boxHeight / (rows.length * LINE_HEIGHT)
        )
      )
    }))
    .reduce((best, option) => (option.size > best.size ? option : best))
}

const NOISE =
  "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='240' height='240'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.9' numOctaves='2'/%3E%3CfeColorMatrix values='0 0 0 0 .5 0 0 0 0 .5 0 0 0 0 .5 0 0 0 1.6 -.5'/%3E%3C/filter%3E%3Crect width='240' height='240' filter='url(%23n)'/%3E%3C/svg%3E\")"

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16))
  return 0.299 * r + 0.587 * g + 0.114 * b
}

/** The two inks a picture is printed in: accent with whichever other color is furthest from it. */
function printPair({ paper, ink, accent }: DesignPalette): [shadow: string, light: string] {
  const gap = (color: string): number => Math.abs(luminance(color) - luminance(accent))
  const other = gap(paper) >= gap(ink) ? paper : ink
  return luminance(accent) < luminance(other) ? [accent, other] : [other, accent]
}

/** One design as plain HTML and CSS, with no script, that fills a page of its format. */
export function buildDesignMarkup(
  recipe: DesignRecipe,
  measure: MeasureLine
): { html: string; css: string; width: number; height: number } {
  const { width, height } =
    DESIGN_FORMATS.find(({ id }) => id === recipe.format) ?? DESIGN_FORMATS[0]
  const layout = DESIGN_LAYOUTS.find(({ id }) => id === recipe.layout) ?? DESIGN_LAYOUTS[0]
  const { paper, ink, accent } = recipe.palette
  const [shadow, light] = printPair(recipe.palette)
  const short = Math.min(width, height)
  const margin = Math.round(short * 0.05)
  const small = Math.round(short * 0.0235)
  const place = ({ box, bleed }: DesignBox): { x: number; y: number; w: number; h: number } => {
    const at = (value: number, size: number): number =>
      bleed && value === 0
        ? 0
        : bleed && value === 12
          ? size
          : margin + (value / 12) * (size - 2 * margin)
    const [x, y] = [at(box[0], width), at(box[1], height)]
    return { x, y, w: at(box[2], width) - x, h: at(box[3], height) - y }
  }
  const css = (part: DesignBox): string => {
    const { x, y, w, h } = place(part)
    return `left:${x.toFixed(1)}px;top:${y.toFixed(1)}px;width:${w.toFixed(1)}px;height:${h.toFixed(1)}px`
  }
  const rules: string[] = []
  const html: string[] = []
  const text = (key: string, part: DesignBox | undefined, value: string, over?: string): void => {
    if (!part || !value.trim()) {
      return
    }
    rules.push(
      `.${key}{${css(part)};align-items:${part.valign === 'end' ? 'flex-end' : 'flex-start'};justify-content:${part.align === 'end' ? 'flex-end' : 'flex-start'};text-align:${part.align ?? 'start'}${over ? `;color:${over}` : ''}}`
    )
    html.push(`<div class="box small ${key}"><p>${lines(value)}</p></div>`)
  }

  if (layout.panel) {
    const { w, h } = place(layout.panel)
    const side = Math.min(w, h)
    rules.push(
      `.panel{${css(layout.panel)}}`,
      layout.panel.round
        ? `.panel i{width:${side}px;height:${side}px;border-radius:50%;margin:auto}`
        : '.panel i{width:100%;height:100%}'
    )
    html.push('<div class="box panel"><i></i></div>')
  }
  if (layout.picture) {
    rules.push(`.picture{${css(layout.picture)}}`)
    if (layout.picture.round) {
      const { w, h } = place(layout.picture)
      rules.push(
        `.shot{width:${Math.min(w, h)}px;height:${Math.min(w, h)}px;border-radius:50%;margin:auto}`
      )
    }
    html.push(
      recipe.picture
        ? recipe.treatment === 'color'
          ? `<div class="box picture"><div class="shot"><img src="${escapeHtml(recipe.picture)}" alt=""></div></div>`
          : `<div class="box picture"><div class="shot ${recipe.treatment}"><div class="ink"><img src="${escapeHtml(recipe.picture)}" alt=""></div></div></div>`
        : '<div class="box picture"><div class="shot empty"></div></div>'
    )
  }
  const overPicture = layout.id === 'Cover'
  if (overPicture && recipe.picture) {
    html.push('<div class="shade"></div>')
  }

  const head: DesignHeadline = layout.headline
  const area = place(head)
  const [boxW, boxH] = head.vertical ? [area.h, area.w] : [area.w, area.h]
  const repeat = head.repeat ?? 1
  const { rows, size } = fitHeadline(recipe.headline, boxW, boxH / repeat, (line) =>
    measure(line, recipe.typeface)
  )
  const headInk = head.onPanel
    ? overPicture && !recipe.picture
      ? ink
      : overPicture
        ? '#ffffff'
        : paper
    : recipe.accentHeadline
      ? accent
      : ink
  rules.push(
    `.headline{${css(head)};color:${headInk};font-size:${size}px;${
      head.vertical
        ? 'writing-mode:vertical-rl;transform:rotate(180deg);align-items:flex-start;justify-content:flex-start;'
        : `align-items:${head.valign === 'end' ? 'flex-end' : head.valign === 'center' ? 'center' : 'flex-start'};`
    }}`
  )
  const row = rows.map(escapeHtml).join('<br>')
  html.push(
    `<div class="box headline"><h1>${Array.from({ length: repeat }, () => row).join('<br>')}</h1></div>`
  )
  const smallInk =
    overPicture && recipe.picture ? '#ffffff' : layout.id === 'Spine' ? paper : undefined
  text('name', layout.name, recipe.name, smallInk)
  text('intro', layout.intro, recipe.intro)
  text('details', layout.details, recipe.details, smallInk)
  for (const [index, at] of (layout.rules ?? []).entries()) {
    rules.push(`.rule${index}{top:${(margin + (at / 12) * (height - 2 * margin)).toFixed(1)}px}`)
    html.push(`<div class="rule rule${index}"></div>`)
  }
  if (recipe.showGrid) {
    html.push(`<div class="grid">${'<i></i>'.repeat(48)}</div>`)
  }
  if (recipe.grain) {
    html.push('<div class="grain"></div>')
  }

  const dot = Math.max(6, Math.round(short / 120))
  const treatments: Record<DesignTreatment, string[]> = {
    color: [],
    mono: ['.mono img{filter:grayscale(1) contrast(1.12)}'],
    duotone: [
      `.duotone{background:${light}}`,
      '.duotone .ink{mix-blend-mode:multiply}',
      '.duotone img{filter:grayscale(1) contrast(1.25)}',
      `.duotone::after{content:'';position:absolute;inset:0;background:${shadow};mix-blend-mode:lighten}`
    ],
    halftone: [
      `.halftone{background:${light}}`,
      '.halftone .ink{position:relative;isolation:isolate;filter:contrast(9);mix-blend-mode:multiply;background:#fff}',
      '.halftone img{filter:grayscale(1) contrast(1.1) brightness(1.35)}',
      `.halftone .ink::after{content:'';position:absolute;inset:0;opacity:.5;background:radial-gradient(circle,#000,#fff) 0 0/${dot}px ${dot}px}`,
      `.halftone::after{content:'';position:absolute;inset:0;background:${shadow};mix-blend-mode:lighten}`
    ]
  }
  const pictureRules = recipe.picture
    ? [
        `${recipe.treatment === 'color' ? '' : '.ink,'}.shot img{display:block;width:100%;height:100%}`,
        `.shot img{object-fit:cover;object-position:${recipe.offsetX}% ${recipe.offsetY}%${recipe.zoom === 100 ? '' : `;transform:scale(${recipe.zoom / 100});transform-origin:${recipe.offsetX}% ${recipe.offsetY}%`}}`,
        ...treatments[recipe.treatment]
      ]
    : [`.empty{background:${accent}}`]
  return {
    width,
    height,
    html: `<main class="page">\n${html.join('\n')}\n</main>`,
    css: [
      '*{box-sizing:border-box;margin:0}',
      `html,body{background:${paper}}`,
      `.page{position:relative;overflow:hidden;width:${width}px;height:${height}px;background:${paper};color:${ink};font-family:${DESIGN_FONT_STACKS[recipe.typeface]}}`,
      '.box{position:absolute;display:flex}',
      `.headline h1{font-size:1em;font-weight:${DESIGN_FONT_WEIGHTS[recipe.typeface]};line-height:${LINE_HEIGHT};letter-spacing:-0.045em;white-space:nowrap}`,
      `.small{font-size:${small}px;line-height:1.32;font-weight:500;letter-spacing:-0.01em}`,
      ...(layout.panel ? [`.panel i{display:block;background:${accent}}`] : []),
      ...(layout.rules
        ? [
            `.rule{position:absolute;left:${margin}px;right:${margin}px;height:2px;background:currentColor}`
          ]
        : []),
      ...(overPicture && recipe.picture
        ? [
            '.shade{position:absolute;inset:0;background:linear-gradient(180deg,rgb(0 0 0/.38),transparent 24%,transparent 45%,rgb(0 0 0/.62))}'
          ]
        : []),
      ...(layout.picture
        ? [
            `.shot{position:relative;overflow:hidden;width:100%;height:100%${recipe.treatment === 'color' ? '' : ';isolation:isolate'}}`,
            ...pictureRules
          ]
        : []),
      ...(recipe.grain
        ? [
            `.grain{position:absolute;inset:0;background:${NOISE};mix-blend-mode:overlay;opacity:.55}`
          ]
        : []),
      ...(recipe.showGrid
        ? [
            `.grid{position:absolute;inset:${margin}px;display:grid;grid-template-columns:repeat(6,1fr);grid-template-rows:repeat(8,1fr);gap:${Math.round(margin / 4)}px}`,
            '.grid i{border:1px solid;opacity:.28}'
          ]
        : []),
      ...rules
    ].join('\n')
  }
}
