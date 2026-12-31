/** Edges on a 12 by 12 grid inside the margins; `bleed` runs 0 and 12 out to the page edge. */
export type DesignBox = {
  box: readonly [left: number, top: number, right: number, bottom: number]
  bleed?: boolean
  align?: 'start' | 'center' | 'end'
  valign?: 'start' | 'center' | 'end'
}

export type DesignHeadline = DesignBox & {
  /** Turned to read bottom to top. */
  vertical?: boolean
  repeat?: number
  /** Sits on the accent panel or the picture, so it is drawn in the paper color. */
  onPanel?: boolean
}

export type DesignLayout = {
  id: string
  headline: DesignHeadline
  picture?: DesignBox & { round?: boolean }
  panel?: DesignBox & { round?: boolean }
  name?: DesignBox
  intro?: DesignBox
  details?: DesignBox
  rules?: readonly number[]
}

const top = (right = 6): DesignBox => ({ box: [0, 0, right, 1] })
const topRight: DesignBox = { box: [6, 0, 12, 1], align: 'end' }
const foot = (left: number, right: number, align?: 'end'): DesignBox => ({
  box: [left, 10.6, right, 12],
  valign: 'end',
  align
})

export const DESIGN_LAYOUTS: readonly DesignLayout[] = [
  {
    id: 'Hush',
    headline: { box: [5, 8, 12, 12], valign: 'end' },
    picture: { box: [0, 0, 4, 4] },
    name: topRight,
    details: foot(0, 4)
  },
  {
    id: 'Ledge',
    headline: { box: [0, 0.9, 12, 5] },
    picture: { box: [3, 5.6, 12, 12], bleed: true },
    name: { box: [0, 0, 6, 0.8] },
    intro: { box: [0, 5.6, 2.8, 9] },
    details: foot(0, 2.8)
  },
  {
    id: 'Chorus',
    headline: { box: [0, 0, 9, 12], repeat: 3 },
    picture: { box: [6.4, 3.4, 12, 9.4], bleed: true },
    intro: { box: [9.2, 0, 12, 2.6] },
    details: foot(9.2, 12)
  },
  {
    id: 'Column',
    headline: { box: [8, 0, 12, 12], vertical: true },
    picture: { box: [0, 0, 7.4, 8], bleed: true },
    name: { box: [0, 8.6, 6, 9.4] },
    intro: { box: [0, 9.6, 6, 12] }
  },
  {
    id: 'Shout',
    headline: { box: [0, 2, 12, 10], valign: 'center' },
    name: top(),
    intro: foot(6, 12, 'end'),
    details: foot(0, 5)
  },
  {
    id: 'Cover',
    headline: { box: [0, 6.6, 12, 12], valign: 'end', onPanel: true },
    picture: { box: [0, 0, 12, 12], bleed: true },
    name: top(),
    details: topRight
  },
  {
    id: 'Half',
    headline: { box: [0, 7, 9, 12], valign: 'end' },
    picture: { box: [0, 0, 12, 6.2], bleed: true },
    name: { box: [0, 6.6, 6, 7.4] },
    details: foot(9, 12, 'end')
  },
  {
    id: 'Spine',
    headline: { box: [4.6, 6, 12, 12], valign: 'end' },
    panel: { box: [0, 0, 3.8, 12], bleed: true },
    picture: { box: [4.6, 0, 12, 5.4] },
    name: { box: [0, 0, 3, 1] },
    details: foot(0, 3)
  },
  {
    id: 'Sun',
    headline: { box: [0, 0, 12, 4.6] },
    panel: { box: [2.2, 5, 9.8, 12], round: true },
    name: foot(0, 3),
    details: foot(9, 12, 'end')
  },
  {
    id: 'Porthole',
    headline: { box: [0, 8, 12, 12], valign: 'end' },
    picture: { box: [2, 0.8, 10, 7.4], round: true },
    name: top(3),
    details: { box: [9, 0, 12, 1], align: 'end' }
  },
  {
    id: 'Index',
    headline: { box: [0, 0.8, 12, 6], valign: 'start' },
    name: { box: [0, 0, 6, 0.8] },
    intro: { box: [6, 7.2, 12, 9.4] },
    details: { box: [0, 7.2, 5, 9.4] },
    picture: { box: [6, 9.4, 12, 12] },
    rules: [0.7, 6.8]
  },
  {
    id: 'Corner',
    headline: { box: [0, 0, 10, 6] },
    panel: { box: [6, 6.4, 12, 12], bleed: true },
    name: foot(0, 5),
    intro: { box: [0, 6.6, 5, 9] }
  },
  {
    id: 'Band',
    headline: { box: [0, 4.2, 12, 7.8], valign: 'center', onPanel: true },
    panel: { box: [0, 3.8, 12, 8.2], bleed: true },
    name: top(),
    intro: foot(0, 6),
    details: foot(8, 12, 'end')
  },
  {
    id: 'Gallery',
    headline: { box: [0, 9.2, 7, 12], valign: 'end' },
    picture: { box: [0, 1, 12, 8.8] },
    name: { box: [0, 0, 6, 0.8] },
    details: foot(8, 12, 'end')
  },
  {
    id: 'Split',
    headline: { box: [0, 0.9, 5.6, 9], valign: 'start' },
    picture: { box: [6.2, 0, 12, 12], bleed: true },
    name: { box: [0, 0, 5, 0.8] },
    intro: { box: [0, 9, 5.4, 10.6] },
    details: foot(0, 5)
  },
  {
    id: 'Stack',
    headline: { box: [0, 0, 12, 12], repeat: 4 }
  },
  {
    id: 'Stamp',
    headline: { box: [0, 0, 12, 7.4] },
    picture: { box: [7.6, 7.8, 12, 12] },
    name: foot(0, 4),
    intro: { box: [0, 8, 6, 10] }
  },
  {
    id: 'Block',
    headline: { box: [0.6, 5.4, 11.4, 11.4], valign: 'end', onPanel: true },
    panel: { box: [0, 2, 12, 12] },
    name: { box: [0, 0, 6, 1.2] },
    details: { box: [6, 0, 12, 1.2], align: 'end' }
  }
]
