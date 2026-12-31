import type { CdpCommandSender } from '../../../browser/cdp/debugger/cdp-command-sender'
import {
  assertFinitePointerValues,
  trackCdpClickCount,
  type CdpPointerState
} from '../../../browser/cdp/input/cdp-pointer-input'
import {
  imeFallbackKeyEvent,
  parseCdpKeyEvent,
  type CdpKeyEvent
} from '../../../browser/cdp/input/cdp-keyboard-us-layout'
import {
  cdpPointerButtonFromMask,
  cdpPointerButtonMask,
  normalizeCdpPointerButton
} from '../../../browser/cdp/input/cdp-pointer-targets'
import type { ExternalChromiumHeldButtonsState } from './external-chromium-mouse-input'

// Off macOS the renderer maps these itself; there CDP keys carry no editing command unless named.
const MAC_EDITING_COMMANDS: Record<string, string> = {
  a: 'selectAll',
  c: 'copy',
  v: 'paste',
  x: 'cut',
  z: 'undo'
}
const META = 4
const SHIFT = 8

export function createLivePointer(): CdpPointerState {
  return { x: 0, y: 0, button: 'none', buttons: 0, clickCount: 1, lastClick: null }
}

/** Sends a watcher's pointer and keys straight to the page; null for anything the helper must do. */
export function runExternalChromiumLiveInput(
  send: CdpCommandSender,
  pointer: CdpPointerState,
  heldButtons: ExternalChromiumHeldButtonsState,
  method: string,
  params: Record<string, unknown>
): Promise<unknown> | null {
  const plain = !Array.isArray(params.modifiers) || params.modifiers.length === 0
  if (typeof params.expectUrl === 'string' || !plain) {
    return null
  }
  if (method === 'browserKeyboardInsertText' && typeof params.text === 'string') {
    return send('Input.insertText', { text: params.text }).then(() => ({ inserted: true }))
  }
  if (method === 'browserKeypress') {
    const raw = String(params.key ?? '')
    const key = parseCdpKeyEvent(raw) ?? imeFallbackKeyEvent(raw)
    return key && pressKey(send, key).then(() => ({ pressed: raw }))
  }
  if (typeof params.x !== 'number' || typeof params.y !== 'number') {
    return null
  }
  const { x, y } = params
  assertFinitePointerValues({ x, y })
  if (method === 'browserMouseMove') {
    Object.assign(pointer, { x, y })
    const buttons = heldButtons.mask
    return send('Input.dispatchMouseEvent', {
      type: 'mouseMoved',
      x,
      y,
      buttons,
      button: cdpPointerButtonFromMask(buttons)
    }).then(() => ({ moved: true }))
  }
  if (method === 'browserMouseWheel') {
    return send('Input.dispatchMouseEvent', {
      type: 'mouseWheel',
      x,
      y,
      deltaX: Number(params.dx ?? 0),
      deltaY: Number(params.dy ?? 0),
      buttons: heldButtons.mask
    }).then(() => ({ scrolled: true }))
  }
  if (method !== 'browserMouseDown' && method !== 'browserMouseUp') {
    return null
  }
  const button = normalizeCdpPointerButton(
    typeof params.button === 'string' ? params.button : undefined
  )
  const mask = cdpPointerButtonMask(button)
  Object.assign(pointer, { x, y })
  const down = method === 'browserMouseDown'
  if (down) {
    pointer.clickCount = trackCdpClickCount(pointer, button)
    heldButtons.mask |= mask
  } else {
    heldButtons.mask &= ~mask
  }
  return send('Input.dispatchMouseEvent', {
    type: down ? 'mousePressed' : 'mouseReleased',
    x,
    y,
    button,
    buttons: heldButtons.mask,
    clickCount: pointer.clickCount
  }).then(() => (down ? { pressed: true, positioned: true } : { released: true, positioned: true }))
}

async function pressKey(send: CdpCommandSender, event: CdpKeyEvent): Promise<void> {
  const { key, code, keyCode, location, selfModifier, text } = event
  const command =
    process.platform === 'darwin' && (event.modifiers & META) !== 0
      ? MAC_EDITING_COMMANDS[key.toLowerCase()]
      : undefined
  const shared = {
    key,
    code,
    windowsVirtualKeyCode: keyCode,
    nativeVirtualKeyCode: keyCode,
    location
  }
  const down = send('Input.dispatchKeyEvent', {
    ...shared,
    type: text === null ? 'rawKeyDown' : 'keyDown',
    modifiers: event.modifiers,
    ...(text === null ? {} : { text, unmodifiedText: text }),
    ...(command
      ? { commands: [command === 'undo' && (event.modifiers & SHIFT) !== 0 ? 'redo' : command] }
      : {})
  })
  const up = send('Input.dispatchKeyEvent', {
    ...shared,
    type: 'keyUp',
    modifiers: event.modifiers & ~selfModifier
  })
  await Promise.all([down, up])
}
