import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('electron', () => ({
  app: { getPath: () => '/tmp' },
  ipcMain: { handle: vi.fn() }
}))

import { getOpensInFastWindow, setOpensInFastWindow } from './fast-window'

const tempDirs: string[] = []

function makeTempDir(prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), prefix))
  tempDirs.push(dir)
  return dir
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true })
  }
})

describe('fast-window sentinel persistence', () => {
  it('returns null on pure Electron installs with neither binary nor sentinel', async () => {
    const userData = makeTempDir('ceruden-fw-ud-')
    const binDir = makeTempDir('ceruden-fw-bin-')
    const execPath = join(binDir, 'Ceruden')
    writeFileSync(execPath, '')

    await expect(getOpensInFastWindow(userData, execPath, 'darwin')).resolves.toBeNull()
  })

  it('returns true when the bundled fast-window binary exists and toggles cleanly via sentinel', async () => {
    const userData = makeTempDir('ceruden-fw-ud-')
    const binDir = makeTempDir('ceruden-fw-bin-')
    const execPath = join(binDir, 'Ceruden.exe')
    writeFileSync(execPath, '')
    writeFileSync(join(binDir, 'ceruden-chat-window.exe'), '')

    await expect(getOpensInFastWindow(userData, execPath, 'win32')).resolves.toBe(true)

    await setOpensInFastWindow(false, userData)
    await expect(getOpensInFastWindow(userData, execPath, 'win32')).resolves.toBe(false)

    await setOpensInFastWindow(true, userData)
    await expect(getOpensInFastWindow(userData, execPath, 'win32')).resolves.toBe(true)
  })

  it('returns false when opens-in-full-window sentinel exists even without bundled binary so users can switch back', async () => {
    const userData = join(makeTempDir('ceruden-fw-ud-'), 'nested-profile')
    const binDir = makeTempDir('ceruden-fw-bin-')
    const execPath = join(binDir, 'ceruden-ide')
    writeFileSync(execPath, '')

    await setOpensInFastWindow(false, userData)
    await expect(getOpensInFastWindow(userData, execPath, 'linux')).resolves.toBe(false)

    await setOpensInFastWindow(true, userData)
    await expect(getOpensInFastWindow(userData, execPath, 'linux')).resolves.toBeNull()
  })
})
