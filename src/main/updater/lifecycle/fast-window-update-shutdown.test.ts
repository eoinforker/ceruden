import { describe, expect, it, vi } from 'vitest'
import { stopOwnFastWindowForUpdate } from './fast-window-update-shutdown'

describe('stopOwnFastWindowForUpdate', () => {
  it('stops own-install Windows fast window before behind-fast-window engines and ignores other installs', async () => {
    const executable = 'C:\\Users\\alice\\AppData\\Local\\Programs\\Ceruden\\Ceruden.exe'
    const rows = [
      {
        pid: 100,
        ppid: 1,
        name: 'Ceruden.exe',
        command: `"${executable}"`
      },
      {
        pid: 201,
        ppid: 100,
        name: 'Ceruden.exe',
        command: `"${executable}" "C:\\Users\\alice\\AppData\\Local\\Programs\\Ceruden\\resources\\app.asar\\out\\main\\fast-window-engine.js" --behind-fast-window`
      },
      {
        pid: 202,
        ppid: 1,
        name: 'ceruden-chat-window.exe',
        command:
          '"C:\\Users\\alice\\AppData\\Local\\Programs\\Ceruden\\ceruden-chat-window.exe" --fast'
      },
      {
        pid: 203,
        ppid: 1,
        name: 'Ceruden.exe',
        command: `"${executable}" --serve --serve-no-pairing --behind-fast-window`
      },
      {
        pid: 301,
        ppid: 1,
        name: 'ceruden-chat-window.exe',
        command: '"D:\\Other\\Ceruden\\ceruden-chat-window.exe"'
      },
      {
        pid: 302,
        ppid: 1,
        name: 'ceruden-terminal-daemon.exe',
        command:
          '"C:\\Users\\alice\\AppData\\Local\\Ceruden\\daemon-host\\ceruden-terminal-daemon.exe"'
      },
      {
        pid: 303,
        ppid: 1,
        name: 'Ceruden.exe',
        command: `"${executable}" --serve --serve-port 4444`
      }
    ]
    const alive = new Set([201, 202, 203])
    const signalled: number[] = []
    let tick = 1_000

    const result = await stopOwnFastWindowForUpdate(executable, {
      platform: 'win32',
      currentPid: 100,
      readWindowsProcesses: vi.fn(async () => rows),
      signal: (pid) => {
        signalled.push(pid)
        alive.delete(pid)
      },
      isAlive: (pid) => alive.has(pid),
      now: () => tick,
      sleep: vi.fn(async (ms: number) => {
        tick += ms
      })
    })

    // Fast-window binary must be signalled first so it cannot respawn its headless engine.
    expect(signalled).toEqual([202, 201, 203])
    expect(result).toEqual({ signalled: [202, 201, 203], remaining: [] })
  })

  it('stops own-install Linux fast window and behind-fast-window engine while sparing other UIDs and installs', async () => {
    const executable = '/tmp/.mount_Cerude123/ceruden-ide'
    const entries = [
      {
        pid: 10,
        uid: 1000,
        exePath: '/tmp/.mount_Cerude123/ceruden-ide',
        cmdline: '/tmp/.mount_Cerude123/ceruden-ide\0'
      },
      {
        pid: 20,
        uid: 1000,
        exePath: '/tmp/.mount_Cerude123/ceruden-ide',
        cmdline:
          '/tmp/.mount_Cerude123/ceruden-ide\0/tmp/.mount_Cerude123/resources/app.asar/out/main/fast-window-engine.js\0--behind-fast-window\0'
      },
      {
        pid: 21,
        uid: 1000,
        exePath: '/tmp/.mount_Cerude123/ceruden-chat-window',
        cmdline: '/tmp/.mount_Cerude123/ceruden-chat-window\0'
      },
      {
        pid: 30,
        uid: 1001,
        exePath: '/tmp/.mount_Cerude123/ceruden-chat-window',
        cmdline: '/tmp/.mount_Cerude123/ceruden-chat-window\0'
      },
      {
        pid: 31,
        uid: 1000,
        exePath: '/opt/Ceruden/ceruden-chat-window',
        cmdline: '/opt/Ceruden/ceruden-chat-window\0'
      },
      {
        pid: 32,
        uid: 1000,
        exePath: '/tmp/.mount_Cerude123/ceruden-ide',
        cmdline: '/tmp/.mount_Cerude123/ceruden-ide\0--serve\0'
      }
    ]
    const signalled: number[] = []
    let checks = 0
    let tick = 5_000

    const result = await stopOwnFastWindowForUpdate(executable, {
      platform: 'linux',
      currentPid: 10,
      currentUid: 1000,
      listLinuxProcesses: vi.fn(async () => entries),
      signal: (pid) => signalled.push(pid),
      isAlive: () => {
        checks += 1
        return checks <= 2
      },
      now: () => tick,
      sleep: vi.fn(async (ms: number) => {
        tick += ms
      })
    })

    expect(signalled).toEqual([21, 20])
    expect(result).toEqual({ signalled: [21, 20], remaining: [] })
  })

  it('fails open when process inspection throws and skips darwin (handled by mac preflight)', async () => {
    const winFailed = await stopOwnFastWindowForUpdate('C:\\Ceruden\\Ceruden.exe', {
      platform: 'win32',
      currentPid: 1,
      readWindowsProcesses: vi.fn(async () => {
        throw new Error('process table unavailable')
      })
    })
    expect(winFailed).toEqual({ signalled: [], remaining: [] })

    const readWindowsProcesses = vi.fn(async () => [])
    const macSkipped = await stopOwnFastWindowForUpdate(
      '/Applications/Ceruden.app/Contents/MacOS/Ceruden',
      {
        platform: 'darwin',
        currentPid: 1,
        readWindowsProcesses
      }
    )
    expect(macSkipped).toEqual({ signalled: [], remaining: [] })
    expect(readWindowsProcesses).not.toHaveBeenCalled()
  })
})
