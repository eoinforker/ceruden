import { useState } from 'react'
import { defineFixture } from '../../../component-fixtures/component-fixture'
import {
  formatLookFile,
  type LookVersion
} from '../../../../../shared/browser/saved-look/look-file'
import SavedLookBoard from './SavedLookBoard'

const edge = { border: 'line', borderWidth: 1, shadow: null }

const measured: LookVersion = {
  id: 'v1',
  by: 'page',
  savedAt: '2026-12-01T09:00:00.000Z',
  colors: [
    { id: 'page', name: 'Page', value: '#fbfaf7', uses: 12 },
    { id: 'surface', name: 'Surface', value: '#ffffff', uses: 18 },
    { id: 'text', name: 'Text', value: '#22302b', uses: 96 },
    { id: 'muted', name: 'Quiet text', value: '#6d7a74', uses: 41 },
    { id: 'line', name: 'Lines', value: '#dfe4de', uses: 33 },
    { id: 'accent', name: 'Accent', value: '#1f7a5c', uses: 9 },
    { id: 'onAccent', name: 'On accent', value: '#ffffff' },
    { id: 'orange', name: 'Orange', value: '#d9822b', uses: 4 }
  ],
  type: [
    {
      id: 'title',
      name: 'Title',
      family: 'Georgia',
      fallback: 'serif',
      size: 52,
      weight: 600,
      lineHeight: 1.1,
      spacing: -0.02
    },
    {
      id: 'heading',
      name: 'Heading',
      family: 'Georgia',
      fallback: 'serif',
      size: 24,
      weight: 600,
      lineHeight: 1.25,
      spacing: 0
    },
    {
      id: 'body',
      name: 'Body',
      family: 'System',
      fallback: 'sans-serif',
      size: 16,
      weight: 400,
      lineHeight: 1.5,
      spacing: 0
    },
    {
      id: 'small',
      name: 'Small',
      family: 'System',
      fallback: 'sans-serif',
      size: 13,
      weight: 400,
      lineHeight: 1.4,
      spacing: 0
    },
    {
      id: 'label',
      name: 'Button',
      family: 'System',
      fallback: 'sans-serif',
      size: 15,
      weight: 600,
      lineHeight: 1.2,
      spacing: 0
    }
  ],
  spacing: [4, 8, 10, 16, 20, 32, 64].map((value, at) => ({ id: `space-${at + 1}`, value })),
  corners: [6, 10, 16, 999].map((value, at) => ({ id: `corner-${at + 1}`, value })),
  shadows: [
    {
      id: 'shadow-1',
      name: 'Soft',
      layers: [{ x: 0, y: 1, blur: 3, spread: 0, color: '#22302b', opacity: 0.12 }]
    },
    {
      id: 'shadow-2',
      name: 'Raised',
      layers: [{ x: 0, y: 8, blur: 24, spread: -6, color: '#22302b', opacity: 0.22 }]
    }
  ],
  pieces: {
    button: {
      fill: 'accent',
      text: 'onAccent',
      border: null,
      borderWidth: 0,
      corner: 'corner-2',
      shadow: null,
      type: 'label',
      padX: 'space-5',
      padY: 'space-3'
    },
    quietButton: {
      ...edge,
      fill: 'surface',
      text: 'text',
      corner: 'corner-2',
      type: 'label',
      padX: 'space-5',
      padY: 'space-3'
    },
    field: {
      ...edge,
      fill: 'surface',
      text: 'text',
      corner: 'corner-1',
      type: 'body',
      padX: 'space-4',
      padY: 'space-3'
    },
    card: {
      ...edge,
      fill: 'surface',
      text: 'text',
      corner: 'corner-3',
      shadow: 'shadow-1',
      type: 'body',
      padX: 'space-5',
      padY: 'space-5'
    }
  }
}

const saved = formatLookFile({
  format: 'ceruden-look',
  name: 'garden.example',
  from: 'https://garden.example/',
  versions: [
    measured,
    {
      ...measured,
      id: 'v2',
      by: 'agent',
      note: 'Warmer accent, and rounder buttons.',
      colors: measured.colors.map((color) =>
        color.id === 'accent' ? { ...color, value: '#a8541f' } : color
      ),
      pieces: { ...measured.pieces, button: { ...measured.pieces.button, corner: 'corner-4' } }
    }
  ]
})

function Board({ start = saved }: { start?: string }): React.JSX.Element {
  const [content, setContent] = useState(start)
  return (
    <div className="h-[1180px]">
      <SavedLookBoard
        content={content}
        file={{
          id: 'look-fixture',
          relativePath: '.ceruden/looks/garden-example.look.json',
          worktreeId: 'fixture'
        }}
        onContentChange={setContent}
        onSave={() => Promise.resolve(true)}
      />
    </div>
  )
}

export const board = defineFixture({ width: 1080, render: () => <Board /> })
export const narrow = defineFixture({ width: 420, render: () => <Board /> })
export const broken = defineFixture({ width: 720, render: () => <Board start="{ oops" /> })
export const commenting = defineFixture({
  width: 1080,
  render: () => <Board />,
  interact: (frame) => {
    frame.querySelector<HTMLButtonElement>('button[aria-label="Comment on Accent"]')?.click()
  }
})
