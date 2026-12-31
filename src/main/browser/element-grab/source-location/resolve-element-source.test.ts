import { expect, it } from 'vitest'
import { resolveElementSource, type SourceFetch } from './resolve-element-source'

const PAGE = 'http://localhost:5311/pricing'
const stack = (...frames: string[]): string =>
  [
    'Error: react-stack-top-frame',
    '    at exports.jsxDEV (http://localhost:5311/node_modules/.vite/deps/jsx.js?v=1:246:31)',
    ...frames.map((frame) => `    at ${frame}`),
    '    at Object.react_stack_bottom_frame (http://localhost:5311/deps/react-dom.js:20259:20)',
    '    at App (http://localhost:5311/src/Wrong.tsx:1:1)'
  ].join('\n')

// Generated line 2, column 5 was written at line 4, column 3 of Card.tsx.
const MAP = JSON.stringify({ version: 3, sources: ['Card.tsx'], names: [], mappings: ';IAGE' })
const INLINE = `a\nb\n//# sourceMappingURL=data:application/json;base64,${Buffer.from(MAP).toString('base64')}`

function serve(files: Record<string, string>): { fetch: SourceFetch; asked: string[] } {
  const asked: string[] = []
  return {
    asked,
    fetch: async (url) => {
      asked.push(url)
      return url in files ? new Response(files[url]) : new Response('', { status: 404 })
    }
  }
}

it('reads the written file and line through inline and separate source maps', async () => {
  const { fetch } = serve({
    'http://localhost:5311/src/Card.tsx?t=7': INLINE,
    'http://localhost:5311/out/chunk.js': 'a\nb\n//# sourceMappingURL=maps/chunk.js.map',
    'http://localhost:5311/out/maps/chunk.js.map': MAP.replace(
      'Card.tsx',
      'webpack://app/./src/Card.tsx'
    )
  })
  const inline = stack('Card (http://localhost:5311/src/Card.tsx?t=7:2:5)')
  const separate = stack('Card (http://localhost:5311/out/chunk.js:2:5)')
  await expect(resolveElementSource([inline], PAGE, fetch)).resolves.toBe('src/Card.tsx:4:3')
  await expect(resolveElementSource([separate], PAGE, fetch)).resolves.toBe('src/Card.tsx:4:3')
})

it('gives the full path when the dev build names it, and ignores a name for another file', async () => {
  const named = (path: string): string =>
    `var _jsxFileName = ${JSON.stringify(path)};\n${INLINE.slice(2)}`
  const { fetch } = serve({
    'http://localhost:5311/src/Card.tsx': named('/srv/apps/web/src/Card.tsx'),
    'http://localhost:5311/lib/Card.tsx': named('/srv/apps/web/src/Other.tsx')
  })
  const picked = (url: string): string => stack(`Card (http://localhost:5311/${url}:2:5)`)
  await expect(resolveElementSource([picked('src/Card.tsx')], PAGE, fetch)).resolves.toBe(
    '/srv/apps/web/src/Card.tsx:4:3'
  )
  await expect(resolveElementSource([picked('lib/Card.tsx')], PAGE, fetch)).resolves.toBe(
    'lib/Card.tsx:4:3'
  )
})

it('names the app code that used a library element, and nothing for an unmapped line', async () => {
  const { fetch } = serve({ 'http://localhost:5311/src/Card.tsx': INLINE })
  const library = stack('Button (http://localhost:5311/node_modules/.vite/deps/ui.js:9:9)')
  const owner = stack('Card (http://localhost:5311/src/Card.tsx:2:5)')
  await expect(resolveElementSource([library, owner], PAGE, fetch)).resolves.toBe(
    'src/Card.tsx:4:3'
  )
  const unmapped = stack('Card (http://localhost:5311/src/Card.tsx:1:1)')
  await expect(resolveElementSource([unmapped], PAGE, fetch)).resolves.toBeNull()
})

it('never requests an address outside the page, however the page asks', async () => {
  const { fetch, asked } = serve({
    'http://localhost:5311/src/evil.js': '//# sourceMappingURL=http://169.254.169.254/latest'
  })
  const stacks = [
    stack('A (http://127.0.0.1:9229/json:2:5)', 'B (file:///etc/passwd:2:5)'),
    stack('C (http://localhost:5311/src/evil.js:2:5)')
  ]
  await expect(resolveElementSource(stacks, PAGE, fetch)).resolves.toBeNull()
  expect(asked).toEqual(['http://localhost:5311/src/evil.js'])
})

it('gives up instead of holding the pick open', async () => {
  const hang: SourceFetch = (_url, init) =>
    new Promise((_resolve, reject) =>
      init?.signal?.addEventListener('abort', () => reject(new Error('aborted')))
    )
  const picked = stack('Card (http://localhost:5311/src/Card.tsx:2:5)')
  await expect(resolveElementSource([picked], PAGE, hang, 20)).resolves.toBeNull()
})
