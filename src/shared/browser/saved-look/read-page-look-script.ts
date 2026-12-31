/**
 * Measures the open page once and returns JSON: colors, type, sizes and the shape of its most used
 * button, field and card. It reads computed style only, never words, pictures or source.
 */
export const READ_PAGE_LOOK_SCRIPT = `(() => {
  const MAX_NODES = 5000
  const paint = document.createElement('canvas').getContext('2d', { willReadFrequently: true })
  const channels = new Map()
  const rgba = (value) => {
    if (!value || value === 'transparent' || value === 'none') return [0, 0, 0, 0]
    let known = channels.get(value)
    if (!known) {
      paint.clearRect(0, 0, 1, 1)
      paint.fillStyle = '#000'
      paint.fillStyle = value
      paint.fillRect(0, 0, 1, 1)
      const [r, g, b, a] = paint.getImageData(0, 0, 1, 1).data
      known = [r, g, b, a / 255]
      channels.set(value, known)
    }
    return known
  }
  const hex = (rgb) => '#' + rgb.slice(0, 3).map((part) => Math.round(part).toString(16).padStart(2, '0')).join('')
  const px = (value) => Number.parseFloat(value) || 0

  const all = []
  const gather = (root) => {
    for (const node of root.querySelectorAll('*')) {
      all.push(node)
      if (node.shadowRoot && all.length < 20000) gather(node.shadowRoot)
    }
  }
  gather(document)
  const step = Math.max(1, Math.ceil(all.length / MAX_NODES))

  const documentArea = Math.max(1, document.documentElement.scrollWidth * document.documentElement.scrollHeight)
  const viewArea = Math.max(1, innerWidth * innerHeight)
  const root = [document.body, document.documentElement]
    .filter(Boolean)
    .map((node) => rgba(getComputedStyle(node).backgroundColor))
    .find((color) => color[3] > 0.5)
  let page = root ? hex(root) : '#ffffff'
  const pageRgb = () => [1, 3, 5].map((at) => Number.parseInt(page.slice(at, at + 2), 16))
  const solid = (value) => {
    const [r, g, b, a] = rgba(value)
    if (a < 0.08) return null
    const under = pageRgb()
    return hex([r, g, b].map((part, at) => part * a + under[at] * (1 - a)))
  }

  const colors = new Map()
  const addColor = (value, kind, amount) => {
    if (!value) return
    const seen = colors.get(value) || { value, uses: 0, area: 0, text: 0, border: 0, action: 0 }
    seen[kind] += amount
    seen.uses += 1
    colors.set(value, seen)
  }
  const type = new Map()
  const sizes = { spacing: new Map(), corners: new Map() }
  const count = (map, value, amount = 1) => map.set(value, (map.get(value) || 0) + amount)
  const shadows = new Map()
  const pieces = { button: new Map(), field: new Map(), card: new Map() }

  const readType = (style) => {
    const families = style.fontFamily.split(',').map((name) => name.trim().replace(/^["']|["']$/g, ''))
    const size = px(style.fontSize)
    return {
      families: families.slice(0, 12).map((name) => name.slice(0, 80)),
      size,
      weight: px(style.fontWeight) || 400,
      lineHeight: style.lineHeight === 'normal' ? 1.2 : px(style.lineHeight) / (size || 16),
      spacing: px(style.letterSpacing) / (size || 16)
    }
  }
  const readShadow = (value) => {
    if (!value || value === 'none') return []
    return value.split(/,(?![^(]*\\))/).slice(0, 8).flatMap((layer) => {
      const color = (layer.match(/[a-z-]+\\([^)]*\\)|#[0-9a-f]+/i) || [''])[0]
      const [x, y, blur, spread] = (layer.replace(color, '').match(/-?[\\d.]+px/g) || []).map(px)
      const [r, g, b, a] = rgba(color)
      if (a < 0.01 || layer.includes('inset') || !(x || y || blur || spread)) return []
      return [{ x: x || 0, y: y || 0, blur: blur || 0, spread: spread || 0, color: hex([r, g, b]), opacity: a }]
    })
  }
  const readPiece = (style, rect) => {
    const font = readType(style)
    const border = px(style.borderTopWidth)
    return {
      fill: solid(style.backgroundColor),
      text: solid(style.color) || '#000000',
      border: border > 0 && style.borderTopStyle !== 'none' ? solid(style.borderTopColor) : null,
      borderWidth: border,
      corner: Math.min(px(style.borderTopLeftRadius) * (style.borderTopLeftRadius.endsWith('%') ? rect.height / 100 : 1), 999),
      shadow: readShadow(style.boxShadow),
      type: font,
      padX: Math.max(px(style.paddingLeft), px(style.paddingRight)),
      padY: Math.max(px(style.paddingTop), 0),
      height: rect.height
    }
  }
  const addPiece = (kind, piece) => {
    const key = JSON.stringify([piece.fill, piece.text, piece.border, piece.corner, piece.shadow.length])
    const seen = pieces[kind].get(key)
    if (seen) seen.uses += 1
    else pieces[kind].set(key, { ...piece, uses: 1 })
  }

  for (let at = 0; at < all.length; at += step) {
    const node = all[at]
    if (!(node instanceof HTMLElement)) continue
    const rect = node.getBoundingClientRect()
    if (rect.width < 1 || rect.height < 1) continue
    const style = getComputedStyle(node)
    if (style.visibility === 'hidden' || Number(style.opacity) < 0.05) continue
    const area = rect.width * rect.height
    const fill = rgba(style.backgroundColor)
    if (area >= documentArea * 0.85 && fill[3] > 0.9) page = hex(fill)
    const background = solid(style.backgroundColor)
    const name = node.localName
    const isAction =
      name === 'button' ||
      node.getAttribute('role') === 'button' ||
      (name === 'input' && /^(submit|button)$/.test(node.type)) ||
      (name === 'a' && background !== null && rect.height < 90 && rect.width < 420)
    addColor(background, 'area', Math.min(area, viewArea))
    if (isAction) addColor(background, 'action', 1)

    let letters = 0
    for (const child of node.childNodes) {
      if (child.nodeType === 3) letters += child.data.trim().length
    }
    if (letters) {
      addColor(solid(style.color), 'text', letters)
      const font = readType(style)
      const key = JSON.stringify([font.families[0], font.size, font.weight])
      const heading = /^h[1-6]$/.test(name) ? Number(name[1]) : 0
      const seen = type.get(key) || { ...font, letters: 0, uses: 0, heading: 0 }
      seen.letters += letters
      seen.uses += 1
      if (heading) seen.heading = seen.heading ? Math.min(seen.heading, heading) : heading
      type.set(key, seen)
    }

    const borderWidth = px(style.borderTopWidth) || px(style.borderBottomWidth)
    const border = borderWidth > 0 && borderWidth < 12
      ? solid(px(style.borderTopWidth) ? style.borderTopColor : style.borderBottomColor)
      : null
    addColor(border, 'border', 1)
    for (const gap of [style.paddingTop, style.paddingLeft, style.rowGap, style.columnGap, style.marginBottom]) {
      const value = Math.round(px(gap))
      if (value > 1 && value <= 160) count(sizes.spacing, value)
    }
    const boxed = background !== null || border !== null
    if (boxed && !style.borderTopLeftRadius.endsWith('%')) {
      const corner = Math.round(px(style.borderTopLeftRadius))
      if (corner > 0) count(sizes.corners, Math.min(corner, 999))
    }
    const layers = readShadow(style.boxShadow)
    if (layers.length) {
      const key = JSON.stringify(layers)
      const seen = shadows.get(key) || { layers, uses: 0 }
      seen.uses += 1
      shadows.set(key, seen)
    }

    if (isAction && rect.height >= 20 && rect.height <= 90 && rect.width >= 40 && (boxed || layers.length)) {
      if (name === 'input' || node.textContent.trim()) addPiece('button', readPiece(style, rect))
    } else if ((name === 'input' && /^(text|email|search|url|tel|password|number)$/.test(node.type)) || name === 'textarea' || name === 'select') {
      if (rect.height >= 20) addPiece('field', readPiece(style, rect))
    } else if (
      !isAction && rect.width >= 140 && rect.height >= 70 && area < viewArea * 0.7 &&
      node.childElementCount > 0 && px(style.paddingLeft) >= 6 &&
      (layers.length || border !== null || (background !== null && background !== page)) &&
      (layers.length || px(style.borderTopLeftRadius) > 0 || border !== null)
    ) {
      addPiece('card', readPiece(style, rect))
    }
  }

  const top = (values, amount, by = (item) => item.uses) =>
    [...values].sort((a, b) => by(b) - by(a)).slice(0, amount)
  const topSizes = (map, amount) =>
    top([...map].map(([value, uses]) => ({ value, uses })), amount)
  return JSON.stringify({
    page,
    colors: top(colors.values(), 60),
    type: top(type.values(), 40, (item) => item.letters),
    spacing: topSizes(sizes.spacing, 40),
    corners: topSizes(sizes.corners, 20),
    shadows: top(shadows.values(), 10),
    buttons: top(pieces.button.values(), 12),
    fields: top(pieces.field.values(), 4),
    cards: top(pieces.card.values(), 6)
  })
})()`
