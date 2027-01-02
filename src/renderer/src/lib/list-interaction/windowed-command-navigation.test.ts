import { afterEach, describe, expect, it } from 'vitest'
import { getWindowedCommandNavigation } from './windowed-command-navigation'

const ITEMS = ['a', 'b', 'c', 'd'] as const
const originalNavigator = Object.getOwnPropertyDescriptor(globalThis, 'navigator')

function setUserAgent(userAgent: string): void {
  Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    value: { userAgent }
  })
}

afterEach(() => {
  if (originalNavigator) {
    Object.defineProperty(globalThis, 'navigator', originalNavigator)
  } else {
    Reflect.deleteProperty(globalThis, 'navigator')
  }
})

const keyEvent = (
  key: string,
  mods: Partial<{ ctrlKey: boolean; metaKey: boolean; altKey: boolean; shiftKey: boolean }> = {}
) => ({
  key,
  ctrlKey: mods.ctrlKey ?? false,
  metaKey: mods.metaKey ?? false,
  altKey: mods.altKey ?? false,
  shiftKey: mods.shiftKey ?? false,
  defaultPrevented: false
})

describe('getWindowedCommandNavigation cross-platform modifiers', () => {
  it('uses metaKey to jump to edges on macOS while keeping Ctrl+N/P/J/K single-step', () => {
    setUserAgent('Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0)')
    expect(
      getWindowedCommandNavigation(keyEvent('ArrowDown', { metaKey: true }), ITEMS, 'b')
    ).toEqual({
      targetId: 'd'
    })
    expect(
      getWindowedCommandNavigation(keyEvent('ArrowUp', { metaKey: true }), ITEMS, 'c')
    ).toEqual({
      targetId: 'a'
    })
    expect(
      getWindowedCommandNavigation(keyEvent('ArrowDown', { ctrlKey: true }), ITEMS, 'b')
    ).toEqual({
      targetId: 'c'
    })
    expect(getWindowedCommandNavigation(keyEvent('j', { ctrlKey: true }), ITEMS, 'b')).toEqual({
      targetId: 'c'
    })
    expect(getWindowedCommandNavigation(keyEvent('k', { ctrlKey: true }), ITEMS, 'c')).toEqual({
      targetId: 'b'
    })
  })

  it('uses ctrlKey to jump to edges on Windows and Linux without breaking Ctrl+N/P/J/K stepping', () => {
    for (const ua of [
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64)',
      'Mozilla/5.0 (X11; Linux x86_64)'
    ]) {
      setUserAgent(ua)
      expect(
        getWindowedCommandNavigation(keyEvent('ArrowDown', { ctrlKey: true }), ITEMS, 'b')
      ).toEqual({ targetId: 'd' })
      expect(
        getWindowedCommandNavigation(keyEvent('ArrowUp', { ctrlKey: true }), ITEMS, 'c')
      ).toEqual({ targetId: 'a' })
      expect(
        getWindowedCommandNavigation(keyEvent('ArrowDown', { metaKey: true }), ITEMS, 'b')
      ).toEqual({ targetId: 'c' })
      expect(getWindowedCommandNavigation(keyEvent('j', { ctrlKey: true }), ITEMS, 'b')).toEqual({
        targetId: 'c'
      })
      expect(getWindowedCommandNavigation(keyEvent('k', { ctrlKey: true }), ITEMS, 'c')).toEqual({
        targetId: 'b'
      })
    }
  })
})
