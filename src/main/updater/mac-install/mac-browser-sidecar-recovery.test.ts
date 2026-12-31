import { afterEach, describe, expect, it, vi } from 'vitest'
import { recoverMacBrowserSidecars } from './mac-browser-sidecar-recovery'

const originalPlatform = process.platform
const originalGetuid = process.getuid

afterEach(() => {
  Object.defineProperty(process, 'platform', { value: originalPlatform, configurable: true })
  process.getuid = originalGetuid
})

describe('recoverMacBrowserSidecars', () => {
  it('signals own-bundle ceruden-chat-window and ignores other app bundles', async () => {
    Object.defineProperty(process, 'platform', { value: 'darwin', configurable: true })
    process.getuid = () => 501

    const executable = '/Applications/Ceruden.app/Contents/MacOS/Ceruden'
    const ownFastWindow = '/Applications/Ceruden.app/Contents/MacOS/ceruden-chat-window'
    const otherFastWindow = '/Users/dev/Other/Ceruden.app/Contents/MacOS/ceruden-chat-window'
    const rows = [
      {
        pid: 101,
        parentPid: 1,
        uid: 501,
        startedAt: 'Mon Dec 28 12:00:00 2026',
        command: `${ownFastWindow} --fast`
      },
      {
        pid: 202,
        parentPid: 1,
        uid: 501,
        startedAt: 'Mon Dec 28 12:00:00 2026',
        command: otherFastWindow
      }
    ]
    const signalled: number[] = []
    let tick = 10_000
    const remaining = await recoverMacBrowserSidecars(executable, [101, 202], {
      readProcesses: vi.fn(async (pids: number[]) => rows.filter((row) => pids.includes(row.pid))),
      isOwnedSidecar: vi.fn(async () => false),
      signal: (pid) => signalled.push(pid),
      listBlockers: vi.fn(async () => [202]),
      sleep: vi.fn(async (ms: number) => {
        tick += ms
      }),
      now: () => tick
    })

    expect(signalled).toEqual([101])
    expect(remaining).toEqual([202])
  })

  it('signals own-bundle ceruden-chat-window before --behind-fast-window fallback engine and spares user --serve', async () => {
    Object.defineProperty(process, 'platform', { value: 'darwin', configurable: true })
    process.getuid = () => 501

    const executable = '/Applications/Ceruden.app/Contents/MacOS/Ceruden'
    const ownFastWindow = '/Applications/Ceruden.app/Contents/MacOS/ceruden-chat-window'
    const rows = [
      {
        pid: 301,
        parentPid: 302,
        uid: 501,
        startedAt: 'Mon Dec 28 12:00:00 2026',
        command: `${executable} --serve --serve-no-pairing --behind-fast-window`
      },
      {
        pid: 302,
        parentPid: 1,
        uid: 501,
        startedAt: 'Mon Dec 28 12:00:00 2026',
        command: ownFastWindow
      },
      {
        pid: 303,
        parentPid: 1,
        uid: 501,
        startedAt: 'Mon Dec 28 12:00:00 2026',
        command: `${executable} --serve --serve-port 4444`
      }
    ]
    const signalled: number[] = []
    let tick = 20_000
    const remaining = await recoverMacBrowserSidecars(executable, [301, 302, 303], {
      readProcesses: vi.fn(async (pids: number[]) => rows.filter((row) => pids.includes(row.pid))),
      isOwnedSidecar: vi.fn(async () => false),
      signal: (pid) => signalled.push(pid),
      listBlockers: vi.fn(async () => [303]),
      sleep: vi.fn(async (ms: number) => {
        tick += ms
      }),
      now: () => tick
    })

    expect(signalled).toEqual([302, 301])
    expect(remaining).toEqual([303])
  })
})
