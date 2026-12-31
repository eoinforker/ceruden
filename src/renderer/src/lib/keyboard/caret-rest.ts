const REST_AFTER_MS = 10_000
const WAKING_EVENTS = ['keydown', 'pointerdown', 'focusin', 'input'] as const

/** A blinking caret redraws the window all day; hold it solid once nobody is typing. */
export function installCaretRest(): () => void {
  const root = document.documentElement
  let lastTouchedAt = performance.now()
  let timer: number | undefined

  const settle = (): void => {
    const left = lastTouchedAt + REST_AFTER_MS - performance.now()
    if (left > 0) {
      timer = window.setTimeout(settle, left)
      return
    }
    timer = undefined
    root.toggleAttribute('data-caret-resting', true)
  }
  const wake = (): void => {
    lastTouchedAt = performance.now()
    if (timer === undefined) {
      root.toggleAttribute('data-caret-resting', false)
      timer = window.setTimeout(settle, REST_AFTER_MS)
    }
  }

  wake()
  for (const event of WAKING_EVENTS) {
    window.addEventListener(event, wake, { capture: true, passive: true })
  }
  return () => {
    window.clearTimeout(timer)
    for (const event of WAKING_EVENTS) {
      window.removeEventListener(event, wake, { capture: true })
    }
    root.toggleAttribute('data-caret-resting', false)
  }
}
