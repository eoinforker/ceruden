import { describe, expect, it, vi } from 'vitest'
import { renameWithWindowsRetry } from './team-invite-store-io'

function errnoError(code: string): NodeJS.ErrnoException {
  return Object.assign(new Error(code), { code })
}

describe('renameWithWindowsRetry', () => {
  it('retries transient EPERM, EACCES, and EBUSY errors on win32 and succeeds', async () => {
    const errors = [errnoError('EPERM'), errnoError('EACCES'), errnoError('EBUSY')]
    const renameFn = vi.fn(async () => {
      const next = errors.shift()
      if (next) {
        throw next
      }
    })

    await renameWithWindowsRetry('a.tmp', 'a.json', {
      renameFn,
      platform: 'win32',
      retryDelaysMs: [0, 0, 0, 0]
    })
    expect(renameFn).toHaveBeenCalledTimes(4)
  })

  it('does not retry on POSIX or non-retryable Windows errors, and rethrows after exhausting retries', async () => {
    const posixRename = vi.fn(async () => {
      throw errnoError('EPERM')
    })
    await expect(
      renameWithWindowsRetry('a.tmp', 'a.json', {
        renameFn: posixRename,
        platform: 'linux',
        retryDelaysMs: [0, 0]
      })
    ).rejects.toThrow('EPERM')
    expect(posixRename).toHaveBeenCalledTimes(1)

    const enoentRename = vi.fn(async () => {
      throw errnoError('ENOENT')
    })
    await expect(
      renameWithWindowsRetry('a.tmp', 'a.json', {
        renameFn: enoentRename,
        platform: 'win32',
        retryDelaysMs: [0, 0]
      })
    ).rejects.toThrow('ENOENT')
    expect(enoentRename).toHaveBeenCalledTimes(1)

    const busyRename = vi.fn(async () => {
      throw errnoError('EBUSY')
    })
    await expect(
      renameWithWindowsRetry('a.tmp', 'a.json', {
        renameFn: busyRename,
        platform: 'win32',
        retryDelaysMs: [0, 0]
      })
    ).rejects.toThrow('EBUSY')
    expect(busyRename).toHaveBeenCalledTimes(3)
  })
})
