/** Workspace marks: the logo's rounded line, as [line, fainter second line] on a 32 px grid. */
export const WORKSPACE_GLYPHS = {
  fork: ['M11 25V7', 'M11 17h6a4 4 0 0 0 4-4V7'],
  merge: ['M9 7v6a4 4 0 0 0 4 4h6a4 4 0 0 1 4 4v4', 'M23 7v3M9 25v-1'],
  loop: ['M19 8h-7a4 4 0 0 0-4 4v8a4 4 0 0 0 4 4h8a4 4 0 0 0 4-4v-5', 'M24 8h.01'],
  spiral: ['M24 24V12a4 4 0 0 0-4-4h-8a4 4 0 0 0-4 4v8a4 4 0 0 0 4 4h5', 'M16 16h.01'],
  stair: ['M7 24h3a4 4 0 0 0 4-4v-2', 'M18 14v-2a4 4 0 0 1 4-4h3'],
  bridge: ['M7 23v-5a9 9 0 0 1 18 0v5', 'M16 23v-4'],
  wave: ['M7 21v-8a4.5 4.5 0 0 1 9 0v6a4.5 4.5 0 0 0 9 0v-2', 'M25 10h.01'],
  gate: ['M8 25V11a4 4 0 0 1 4-4h8a4 4 0 0 1 4 4v14', 'M16 25v-9'],
  link: ['M13 10h-1a6 6 0 0 0 0 12h1', 'M19 10h1a6 6 0 0 1 0 12h-1'],
  bolt: ['M18 7l-8 9h12l-8 9', 'M23 8h.01'],
  ladder: ['M9 7v18M23 7v18', 'M16 12h.01M16 20h.01'],
  brackets: ['M14 8h-2a4 4 0 0 0-4 4v2M18 24h2a4 4 0 0 0 4-4v-2', 'M16 16h.01'],
  orbit: ['M15 8a8.5 8.5 0 1 0 9 9', 'M23 9h.01'],
  key: ['M12 7.5a4.5 4.5 0 1 0 0 9a4.5 4.5 0 1 0 0-9', 'M18 18l6 6'],
  stack: ['M8 23h16M8 16h16', 'M13 9h6'],
  plus: ['M16 7v4M16 21v4', 'M7 16h4M21 16h4'],
  hook: ['M21 7v11a6 6 0 0 1-12 0v-1', 'M11 9h.01'],
  chevrons: ['M8 8l7 8-7 8', 'M18 8l7 8-7 8'],
  frame: ['M8 24V12a4 4 0 0 1 4-4h12', 'M24 16v4a4 4 0 0 1-4 4h-4'],
  valley: ['M7 9l9 14 9-14', 'M16 10h.01'],
  peak: ['M7 23l9-14 9 14', 'M16 22h.01'],
  turn: ['M8 10h11a5.5 5.5 0 0 1 0 11h-2', 'M8 21h2'],
  bars: ['M8 24v-6M16 24V8', 'M24 24V14'],
  split: ['M16 25v-6a4 4 0 0 0-4-4h-1a4 4 0 0 1-4-4V8', 'M20 14h1a4 4 0 0 0 4-4V8']
} as const satisfies Record<string, readonly [string, string]>

export type WorkspaceGlyphId = keyof typeof WORKSPACE_GLYPHS
