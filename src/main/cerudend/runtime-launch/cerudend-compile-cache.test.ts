import { mkdirSync, mkdtempSync, readdirSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, it } from 'vitest'
import { forgetOldCompileCaches } from './cerudend-compile-cache'

const roots: string[] = []
afterEach(() => {
  for (const root of roots.splice(0)) {
    rmSync(root, { recursive: true, force: true })
  }
})

it('keeps the engine being started and the two used last, however old its own cache was', async () => {
  const all = mkdtempSync(join(tmpdir(), 'compile-caches-'))
  roots.push(all)
  for (const [name, day] of [
    ['this', 1],
    ['older', 2],
    ['recent', 3],
    ['latest', 4]
  ] as const) {
    mkdirSync(join(all, name))
    writeFileSync(join(all, name, 'compiled'), name)
    utimesSync(join(all, name), new Date(2026, 0, day), new Date(2026, 0, day))
  }
  await forgetOldCompileCaches(join(all, 'this'), new Date(2026, 0, 5))
  expect(readdirSync(all).sort()).toEqual(['latest', 'recent', 'this'])
  expect(readdirSync(join(all, 'this'))).toEqual(['compiled'])
})
