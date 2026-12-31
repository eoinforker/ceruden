import { describe, expect, it, vi } from 'vitest'
import { registerCerudenProtocolClient } from './ceruden-protocol-registration'

describe('registerCerudenProtocolClient', () => {
  it('registers ceruden, cerufox and perient on packaged Windows desktop launches', () => {
    const app = {
      isPackaged: true,
      isDefaultProtocolClient: vi.fn(() => false),
      setAsDefaultProtocolClient: vi.fn(() => true)
    }

    expect(registerCerudenProtocolClient(app, { platform: 'win32', desktopLaunch: true })).toBe(
      true
    )
    expect(app.setAsDefaultProtocolClient).toHaveBeenCalledWith('ceruden')
    expect(app.setAsDefaultProtocolClient).toHaveBeenCalledWith('cerufox')
    expect(app.setAsDefaultProtocolClient).toHaveBeenCalledTimes(3)
    expect(app.setAsDefaultProtocolClient).toHaveBeenCalledWith('perient')
  })

  it('registers only the missing schemes when one is already default', () => {
    const app = {
      isPackaged: true,
      isDefaultProtocolClient: vi.fn((scheme: string) => scheme === 'ceruden'),
      setAsDefaultProtocolClient: vi.fn(() => true)
    }

    expect(registerCerudenProtocolClient(app, { platform: 'win32', desktopLaunch: true })).toBe(
      true
    )
    expect(app.setAsDefaultProtocolClient).toHaveBeenCalledTimes(2)
    expect(app.setAsDefaultProtocolClient).not.toHaveBeenCalledWith('ceruden')
    expect(app.setAsDefaultProtocolClient).toHaveBeenCalledWith('cerufox')
    expect(app.setAsDefaultProtocolClient).toHaveBeenCalledWith('perient')
  })

  it('continues registering remaining schemes when one throws', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const app = {
      isPackaged: true,
      isDefaultProtocolClient: vi.fn(() => false),
      setAsDefaultProtocolClient: vi.fn((scheme: string) => {
        if (scheme === 'ceruden' || scheme === 'perient') {
          throw new Error('registry denied')
        }
        return true
      })
    }

    expect(registerCerudenProtocolClient(app, { platform: 'win32', desktopLaunch: true })).toBe(
      true
    )
    expect(app.setAsDefaultProtocolClient).toHaveBeenCalledWith('cerufox')
    expect(app.setAsDefaultProtocolClient).toHaveBeenCalledTimes(3)
    warn.mockRestore()
  })

  it('does not register outside packaged Windows desktop launches', () => {
    const setAsDefaultProtocolClient = vi.fn(() => true)
    const app = {
      isPackaged: false,
      isDefaultProtocolClient: vi.fn(() => false),
      setAsDefaultProtocolClient
    }

    expect(registerCerudenProtocolClient(app, { platform: 'win32', desktopLaunch: true })).toBe(
      false
    )
    expect(
      registerCerudenProtocolClient(
        { ...app, isPackaged: true },
        { platform: 'darwin', desktopLaunch: true }
      )
    ).toBe(false)
    expect(
      registerCerudenProtocolClient(
        { ...app, isPackaged: true },
        { platform: 'win32', desktopLaunch: false }
      )
    ).toBe(false)
    expect(setAsDefaultProtocolClient).not.toHaveBeenCalled()
  })
})
