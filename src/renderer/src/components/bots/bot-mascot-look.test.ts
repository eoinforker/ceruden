import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { BOT_MASCOT_IDS } from '../../../../shared/bot-avatar'
import { faceMascotSvg, recolorMascotSvg } from './bot-mascot-look'

const SVG =
  '<svg><rect style="fill:var(--avatar-bg,#b3dbf4)"/><g style="opacity:var(--avatar-rim,0)"/></svg>'

describe('recolorMascotSvg', () => {
  it('fills the background and keeps the rim off on a light color', () => {
    expect(recolorMascotSvg(SVG, '#f4c4cf')).toBe(
      '<svg><rect style="fill:#f4c4cf"/><g style="opacity:var(--avatar-rim,0)"/></svg>'
    )
  })

  it('turns the light rim on over a dark color', () => {
    expect(recolorMascotSvg(SVG, '#1f2126')).toBe(
      '<svg><rect style="fill:#1f2126"/><g style="opacity:1"/></svg>'
    )
  })
})

const FACEABLE =
  '<svg><defs><path d="M1"/></defs><g><g><path d="M1"/><g id="face"><circle r="1"/></g></g></g></svg>\n'

describe('faceMascotSvg', () => {
  it('swaps the face and redraws body lines, leaving the defs alone', () => {
    expect(
      faceMascotSvg(FACEABLE, {
        rect: [0, 0, 1, 1],
        at: [1, 2, 3, 4],
        face: '<circle r="2"/>',
        redraw: [['M1', 'M2']]
      })
    ).toBe(
      '<svg><defs><path d="M1"/></defs><g><g><path d="M2"/><g id="face"><circle r="2"/></g></g></g></svg>'
    )
  })
})

function readWebpSize(file: URL): [number, number] | null {
  const bytes = readFileSync(file)
  if (bytes.toString('latin1', 0, 4) !== 'RIFF' || bytes.toString('latin1', 8, 12) !== 'WEBP') {
    return null
  }
  const chunk = bytes.toString('latin1', 12, 16)
  if (chunk === 'VP8X') {
    return [bytes.readUIntLE(24, 3) + 1, bytes.readUIntLE(27, 3) + 1]
  }
  if (chunk === 'VP8L' && bytes[20] === 0x2f) {
    const bits = bytes.readUInt32LE(21)
    return [(bits & 0x3fff) + 1, ((bits >> 14) & 0x3fff) + 1]
  }
  if (chunk === 'VP8 ') {
    return [bytes.readUInt16LE(26) & 0x3fff, bytes.readUInt16LE(28) & 0x3fff]
  }
  return null
}

describe('the bundled mascots', () => {
  const mascots = new URL('../../../../shared/bot-mascots/', import.meta.url)
  const mobileMascots = new URL('../../../../../mobile/assets/bot-mascots/', import.meta.url)

  it('includes all 20 expected mascot IDs', () => {
    expect(BOT_MASCOT_IDS).toHaveLength(20)
  })

  it.each(BOT_MASCOT_IDS)('%s has matching desktop, rim, and mobile WebPs', (id) => {
    const webpUrl = new URL(`${id}.webp`, mascots)
    const rimUrl = new URL(`${id}-rim.webp`, mascots)
    const mobileUrl = new URL(`${id}.webp`, mobileMascots)

    expect(existsSync(webpUrl)).toBe(true)
    expect(readWebpSize(webpUrl)).toEqual([512, 512])

    expect(existsSync(rimUrl)).toBe(true)
    expect(readWebpSize(rimUrl)).toEqual([256, 256])

    expect(existsSync(mobileUrl)).toBe(true)
    expect(readWebpSize(mobileUrl)).toEqual([256, 256])
  })
})
