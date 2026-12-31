import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, it } from 'vitest'
import { readWalkthrough, writeWalkthrough } from './walkthrough-files'
import { walkthroughPage } from './walkthrough-page'

const folders: string[] = []
afterEach(() => {
  for (const folder of folders.splice(0)) {
    rmSync(folder, { recursive: true, force: true })
  }
})
function folder(): string {
  const path = mkdtempSync(join(tmpdir(), 'walkthrough-test-'))
  folders.push(path)
  return path
}

const ID = 'aabbccddeeff'
const STEP = { image: `walkthrough-${ID}-01.jpg`, width: 800, height: 600 }

it('keeps words from the checked page as text', () => {
  const hostile = `</style><script>alert(1)</script>"><img src=x onerror='a'>&`
  const page = walkthroughPage(
    { title: hostile, steps: [{ ...STEP, text: hostile, note: hostile }] },
    (image) => image
  )
  expect(page).not.toContain('<script')
  expect(page).not.toContain('<img src=x')
  expect(page).toContain('&lt;/style&gt;&lt;script&gt;alert(1)&lt;/script&gt;')
})

it.each(['../../etc/passwd', '', `${ID}/..`, ID.toUpperCase(), `${ID}\n`])(
  'refuses an id that could name another file: %j',
  (id) => {
    expect(() => readWalkthrough(folder(), id)).toThrow('--id must be one')
  }
)

it('refuses a picture outside its folder', () => {
  const path = folder()
  writeWalkthrough(path, ID, {
    title: 'x',
    steps: [{ ...STEP, text: 'x', image: '../secret.png' }]
  })
  expect(() => readWalkthrough(path, ID)).toThrow()
})
