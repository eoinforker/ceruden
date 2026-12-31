import type { NativeChatComposerHandle } from '../native-chat-composer-types'

const STORAGE_KEY = 'ceruden.launchMessageBox'
/** A chat that has not opened by now is not coming; the box would only be in the way. */
const GIVE_UP_MS = 30_000
/** Set by the chat around its message box, which has not loaded yet. */
const CHAT_COLORS = [
  '--ring',
  '--chat-composer-surface',
  '--chat-composer-border',
  '--chat-foreground-strong',
  '--chat-foreground-faint'
]
const CARD_SELECTOR = '[data-composer-field] .native-chat-composer-card'

type SavedBox = {
  window: [width: number, height: number]
  left: number
  bottom: number
  width: number
  height: number
  placeholder: string
  fontSize: string
  dark: boolean
  colors: string[]
}
type OpenBox = {
  card: HTMLElement
  input: HTMLTextAreaElement
  composing: boolean
  close: () => void
}

let open: OpenBox | null = null

/** A message box from the first frame, where the last chat left one, so nothing typed while chats load is lost. */
export function showLaunchMessageBox(): void {
  const saved = readSavedBox()
  if (!saved || open) {
    return
  }
  const card = document.createElement('div')
  card.className =
    'native-chat-composer-card fixed border border-chat-composer-border bg-chat-composer-surface p-1.5 shadow-xs rounded-xl'
  card.style.left = `${saved.left}px`
  card.style.bottom = `${saved.bottom}px`
  card.style.width = `${saved.width}px`
  card.style.minHeight = `${saved.height}px`
  card.style.setProperty('--composer-atomic-width', 'calc(var(--spacing) * 10)')
  const color = (): void => {
    const sameTheme = saved.dark === isDark()
    CHAT_COLORS.forEach((name, index) =>
      card.style.setProperty(name, sameTheme ? saved.colors[index] : '')
    )
  }
  color()
  // The app applies its theme after this first frame.
  const themeChanges = new MutationObserver(color)
  themeChanges.observe(document.documentElement, { attributeFilter: ['class'] })

  const input = document.createElement('textarea')
  input.className =
    'field-sizing-content block w-full min-h-12 max-h-[calc(8lh+0.5rem)] resize-none bg-transparent px-2 py-1 text-sm text-chat-foreground-strong outline-none placeholder:text-chat-foreground-faint scrollbar-sleek'
  input.style.fontSize = saved.fontSize
  input.placeholder = saved.placeholder
  input.setAttribute('aria-label', saved.placeholder)
  card.append(input)

  // Another part of the app is wanted: get out of its way, and keep the text for the chat.
  const stepAside = (event: Event): void => {
    if (!(event.target instanceof Node && card.contains(event.target))) {
      card.hidden = true
    }
  }
  const giveUp = window.setTimeout(() => {
    // Text waits for the next chat instead of being dropped.
    if (!input.value) {
      box.close()
    }
  }, GIVE_UP_MS)
  const box: OpenBox = {
    card,
    input,
    composing: false,
    close: () => {
      window.clearTimeout(giveUp)
      themeChanges.disconnect()
      document.removeEventListener('pointerdown', stepAside, true)
      document.removeEventListener('focusin', stepAside, true)
      window.removeEventListener('resize', stepAside)
      card.remove()
      open = null
    }
  }
  input.addEventListener('compositionstart', () => (box.composing = true))
  input.addEventListener('compositionend', () => (box.composing = false))
  input.addEventListener('keydown', (event) => {
    // The chat that would send it is not open yet.
    if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
      event.preventDefault()
    }
  })
  document.addEventListener('pointerdown', stepAside, true)
  document.addEventListener('focusin', stepAside, true)
  window.addEventListener('resize', stepAside)
  open = box
  document.body.append(card)
  input.focus({ preventScroll: true })
}

/** Moves what was typed, and the cursor, into the chat's own message box once it can take them. */
export function handOffLaunchMessage(
  composer: () => Pick<
    NativeChatComposerHandle,
    'acceptsText' | 'appendText' | 'focus' | 'insertTypedText'
  > | null
): () => void {
  let frame = 0
  const attempt = (): void => {
    if (!open) {
      return
    }
    const target = composer()
    if (open.composing || !target?.acceptsText()) {
      frame = requestAnimationFrame(attempt)
      return
    }
    const { input, close } = open
    if (document.activeElement === input) {
      // After any saved draft, as typing it there would.
      target.focus({ caretAtEnd: true })
      target.insertTypedText(input.value)
    } else if (input.value) {
      target.appendText(input.value)
    }
    close()
  }
  attempt()
  return () => cancelAnimationFrame(frame)
}

/** Remembers where the message box stands, for the next launch; nothing typed in it is kept. */
export function installLaunchMessageBoxMemory(): () => void {
  let idle = 0
  const remember = (): void => {
    const card = [...document.querySelectorAll<HTMLElement>(CARD_SELECTOR)].find((candidate) =>
      candidate.checkVisibility({ visibilityProperty: true })
    )
    const editor = card?.querySelector('[data-native-chat-prompt-editor]')
    if (!card || !editor) {
      localStorage.removeItem(STORAGE_KEY)
      return
    }
    const { left, bottom, width, height } = card.getBoundingClientRect()
    const styles = getComputedStyle(card)
    const box: SavedBox = {
      window: [innerWidth, innerHeight],
      left,
      bottom: innerHeight - bottom,
      width,
      height,
      placeholder: editor.getAttribute('data-placeholder-text') ?? '',
      fontSize: getComputedStyle(editor).fontSize,
      dark: isDark(),
      colors: CHAT_COLORS.map((name) => styles.getPropertyValue(name))
    }
    localStorage.setItem(STORAGE_KEY, JSON.stringify(box))
  }
  // A force quit skips pagehide, so a message box in use is remembered as well.
  const rememberSoon = (event: FocusEvent): void => {
    if (event.target instanceof Element && event.target.closest(CARD_SELECTOR)) {
      cancelIdleCallback(idle)
      idle = requestIdleCallback(remember)
    }
  }
  window.addEventListener('pagehide', remember)
  document.addEventListener('focusin', rememberSoon)
  return () => {
    cancelIdleCallback(idle)
    window.removeEventListener('pagehide', remember)
    document.removeEventListener('focusin', rememberSoon)
  }
}

function isDark(): boolean {
  return document.documentElement.classList.contains('dark')
}

function readSavedBox(): SavedBox | null {
  try {
    const saved: SavedBox | null = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null')
    const sameWindow = saved?.window[0] === innerWidth && saved.window[1] === innerHeight
    return sameWindow ? saved : null
  } catch {
    return null
  }
}
