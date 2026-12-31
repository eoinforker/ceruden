import { expect, it } from 'vitest'
import { matchPageSourceFiles, parsePageSource } from './page-source-file'

it('reads a page source without mistaking a drive letter for a line', () => {
  expect(parsePageSource('src/App.tsx:11:7')).toEqual({
    path: 'src/App.tsx',
    absolute: false,
    line: 11,
    column: 7
  })
  expect(parsePageSource('C:\\work\\App.tsx:3')).toEqual({
    path: 'C:/work/App.tsx',
    absolute: true,
    line: 3,
    column: null
  })
  expect(parsePageSource('C:\\work\\App.tsx')?.path).toBe('C:/work/App.tsx')
})

const match = (files: string[], source: string): string[] => {
  const place = parsePageSource(source)
  return place ? matchPageSourceFiles(files, place) : []
}

it('finds the file under a nested dev server root and never climbs out of the workspace', () => {
  const files = ['apps/web/src/App.tsx', 'src/MyApp.tsx']
  expect(match(files, 'src/App.tsx')).toEqual(['apps/web/src/App.tsx'])
  expect(match(files, 'App.tsx')).toEqual(['apps/web/src/App.tsx'])
  expect(match(['../src/App.tsx'], '../src/App.tsx')).toEqual([])
  expect(match(files, 'src/Gone.tsx')).toEqual([])
})

it('tells two apps with the same file apart only when the page gives the full path', () => {
  const files = ['src/App.tsx', 'apps/admin/src/App.tsx', 'apps/web/src/App.tsx']
  expect(match(files, 'src/App.tsx')).toEqual(files)
  expect(match(files, '/srv/shop/apps/web/src/App.tsx:4:3')).toEqual(['apps/web/src/App.tsx'])
  expect(match(['docs/App.tsx'], '/srv/shop/src/App.tsx')).toEqual([])
})
