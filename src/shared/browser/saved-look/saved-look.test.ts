import { describe, expect, it } from 'vitest'
import { addLookVersion, editLook, formatLookFile, parseLookFile, type LookFile } from './look-file'
import { lookFromPage } from './look-from-page'
import { lookSource } from './look-path'
import { parsePageMeasurements } from './page-measurements'

const NOW = new Date('2026-12-01T09:00:00.000Z')
const color = (value: string, use: object): object => ({
  value,
  uses: 5,
  area: 0,
  text: 0,
  border: 0,
  action: 0,
  ...use
})
const type = { families: ['Inter'], size: 16, weight: 400, lineHeight: 1.5, spacing: 0 }

const honestPage = {
  page: '#ffffff',
  colors: [
    color('#111827', { text: 900 }),
    color('#2563eb', { action: 4 }),
    color('#e5e7eb', { border: 9 })
  ],
  type: [{ ...type, letters: 900, uses: 20, heading: 0 }],
  spacing: [{ value: 16, uses: 9 }],
  corners: [{ value: 8, uses: 4 }],
  shadows: [],
  buttons: [
    {
      fill: '#2563eb',
      text: '#ffffff',
      border: null,
      borderWidth: 0,
      corner: 8,
      shadow: [],
      type,
      padX: 18,
      padY: 9,
      height: 42,
      uses: 4
    }
  ],
  fields: [],
  cards: []
}

function savedLook(page: unknown): LookFile {
  const measured = parsePageMeasurements(JSON.stringify(page))
  if (!measured) {
    throw new Error('not measured')
  }
  return {
    format: 'ceruden-look',
    name: 'example.com',
    from: 'https://example.com/',
    versions: [{ ...lookFromPage(measured), id: 'v1', by: 'page', savedAt: NOW.toISOString() }]
  }
}

describe('saved look', () => {
  it('lets nothing but plain font names, hex colors and clamped numbers through from a page', () => {
    const attack = 'red;background:url(https://evil.test/x)'
    const look = savedLook({
      ...honestPage,
      title: 'words from the page',
      colors: [...honestPage.colors, color(attack, { text: 5000 }), { value: '#123456' }],
      type: [
        {
          ...type,
          families: ['Evil";} body{display:none', '</style><script>alert(1)</script>', 'Good Font'],
          size: 90,
          weight: 9999,
          lineHeight: 5000,
          letters: 1,
          uses: 1,
          heading: 1
        },
        ...honestPage.type
      ],
      shadows: [
        {
          uses: 1,
          layers: [{ x: 0, y: 9e9, blur: 9e9, spread: 0, color: '#000000', opacity: 40 }]
        }
      ],
      buttons: [{ ...honestPage.buttons[0], fill: 'javascript:alert(1)' }, ...honestPage.buttons]
    })
    const text = formatLookFile(look)
    expect(text).not.toMatch(/evil|script|url\(|display|words from the page/i)
    const saved = parseLookFile(text)
    if (!saved.ok) {
      throw new Error(saved.problem)
    }
    const [version] = saved.look.versions
    expect(version?.type.find(({ id }) => id === 'title')).toMatchObject({
      family: 'Good Font',
      weight: 1000,
      lineHeight: 3
    })
    expect(version?.shadows[0]?.layers[0]).toMatchObject({ y: 200, blur: 300, opacity: 1 })
    expect(parsePageMeasurements('x'.repeat(200_001))).toBeNull()
    expect(parsePageMeasurements('{"page":"url(x)"}')).toBeNull()
  })

  it('refuses a hand or agent edited file that would put raw CSS on the board', () => {
    const text = formatLookFile(savedLook(honestPage))
    const colorEdit = parseLookFile(text.replace('#2563eb', 'url(https://evil.test/x)'))
    expect(colorEdit).toMatchObject({ ok: false })
    const fontEdit = parseLookFile(text.replaceAll('"Inter"', '"Inter, url(x)"'))
    expect(fontEdit).toMatchObject({ ok: false })
  })

  it('round trips the file and never loses the version an edit started from', () => {
    const look = savedLook(honestPage)
    const first = look.versions[0]
    if (!first) {
      throw new Error('no version')
    }
    expect(parseLookFile(formatLookFile(look))).toEqual({ ok: true, look })

    const colors = first.colors.map((item) => ({ ...item, value: '#00aa55' }))
    const edited = editLook(look, first, { colors }, NOW)
    expect(edited.versions.map(({ id, by }) => [id, by])).toEqual([
      ['v1', 'page'],
      ['v2', 'you']
    ])
    expect(edited.versions[0]).toEqual(first)

    const again = editLook(edited, edited.versions[1] ?? first, { spacing: [] }, NOW)
    expect(again.versions).toHaveLength(2)
    const byAgent = addLookVersion(again, { ...first, by: 'agent' }, NOW)
    const back = editLook(byAgent, first, {}, NOW)
    expect(back.versions.map(({ by }) => by)).toEqual(['page', 'you', 'agent', 'you'])
    expect(back.versions[3]).toMatchObject({ id: 'v4', colors: first.colors })
  })

  it('keeps the file inside the looks folder whatever the address says', () => {
    expect(lookSource('https://user:pw@www.example.com/a/../../..%2f..%2fetc?token=1#x')).toEqual({
      name: 'example.com',
      from: 'https://www.example.com/..%2f..%2fetc',
      path: '.ceruden/looks/example-com-2f-2fetc.look.json'
    })
    expect(lookSource('javascript:alert(1)')).toBeNull()
  })
})
