import { chmodSync, mkdirSync, mkdtempSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { cerudendStartRecordsDirectory } from './cerudend-start-records'

const roots: string[] = []
afterEach(() => {
  for (const root of roots.splice(0)) {
    rmSync(root, { recursive: true, force: true })
  }
})

function profile(): string {
  const root = mkdtempSync(join(tmpdir(), 'start-records-'))
  roots.push(root)
  return join(root, 'profile')
}

describe.skipIf(process.platform === 'win32')('where compiled code is loaded from', () => {
  it('is a private folder of the profile, never the app that is running', async () => {
    const userData = profile()
    const records = await cerudendStartRecordsDirectory('/Applications/Ceruden.app/x', {}, userData)
    expect(records).toBe(join(userData, 'engine-start'))
    expect(statSync(join(userData, 'engine-start')).mode & 0o777).toBe(0o700)
    expect(statSync(userData).mode & 0o777).toBe(0o700)
  })

  it.each([0o770, 0o707, 0o777])('is refused when others could write there (%o)', async (mode) => {
    const open = profile()
    mkdirSync(open)
    chmodSync(open, mode)
    expect(await cerudendStartRecordsDirectory('/slot', {}, open)).toBeNull()

    const openInside = profile()
    mkdirSync(join(openInside, 'engine-start'), { recursive: true })
    chmodSync(join(openInside, 'engine-start'), mode)
    expect(await cerudendStartRecordsDirectory('/slot', {}, openInside)).toBeNull()
  })
})
