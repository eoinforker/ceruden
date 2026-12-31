/**
 * Adapted from raphaelsalaja/pond (`packages/ui/src/scroll-fade.ts`, `dom.ts`).
 * MIT License — Copyright (c) 2026 Raphael Salaja. See `resources/licenses/`.
 *
 * Drives `[data-ceruden-scroll-fade]` edge fades defined in `ceruden-tokens.css`.
 * Uses `data-ceruden-scroll-fade` to avoid colliding with Ceruden's existing
 * `[data-account-scroll-list][data-scroll-fade]` attribute contract.
 *
 * Why JS + rAF instead of scroll-driven CSS animations: `animation-timeline: scroll()`
 * never finishes, ticking every frame and stalling popups that wait on running animations.
 */

import { useCallback } from 'react'

const SCROLL_FADE_ATTR = 'data-ceruden-scroll-fade'
const SCROLL_FADE_SELECTOR = `[${SCROLL_FADE_ATTR}]`
const DEFAULT_SIZE_PX = 24
const XHTML_NS = 'http://www.w3.org/1999/xhtml'
const ELEMENT_NODE = 1

type FadeSizes = {
  start: number
  end: number
}

type WiredEntry = {
  sizes: FadeSizes
  frameId: number | null
  dispose: () => void
}

const wired = new WeakMap<HTMLElement, WiredEntry>()
const initializedRoots = new WeakMap<ParentNode, () => void>()

function isElement(target: EventTarget | null | undefined): target is Element {
  return (
    target !== null &&
    target !== undefined &&
    'nodeType' in target &&
    (target as Node).nodeType === ELEMENT_NODE
  )
}

function isHTMLElement(target: EventTarget | null | undefined): target is HTMLElement {
  return isElement(target) && target.namespaceURI === XHTML_NS
}

function readSize(el: HTMLElement, name: string): number {
  const raw = getComputedStyle(el).getPropertyValue(name)
  const value = raw ? Number.parseFloat(raw) : Number.NaN
  return Number.isFinite(value) ? Math.max(0, value) : DEFAULT_SIZE_PX
}

function refresh(el: HTMLElement): void {
  const entry = wired.get(el)
  if (!entry) {
    return
  }
  const horizontal = el.dataset.cerudenScrollFade === 'horizontal'
  const pos = horizontal ? el.scrollLeft : el.scrollTop
  const max = Math.max(
    0,
    horizontal ? el.scrollWidth - el.clientWidth : el.scrollHeight - el.clientHeight
  )
  const start = max > 0 ? Math.min(entry.sizes.start, Math.max(0, pos)) : 0
  const end = max > 0 ? Math.min(entry.sizes.end, Math.max(0, max - pos)) : 0

  const startStyle = `${start}px`
  if (el.style.getPropertyValue('--sf-start') !== startStyle) {
    el.style.setProperty('--sf-start', startStyle)
  }
  const endStyle = `${end}px`
  if (el.style.getPropertyValue('--sf-end') !== endStyle) {
    el.style.setProperty('--sf-end', endStyle)
  }
  const active = start > 0 || end > 0 ? 'on' : 'off'
  if (el.dataset.fadeActive !== active) {
    el.dataset.fadeActive = active
  }
}

function schedule(el: HTMLElement): void {
  const entry = wired.get(el)
  if (!entry || entry.frameId !== null) {
    return
  }
  entry.frameId = requestAnimationFrame(() => {
    const current = wired.get(el)
    if (!current) {
      return
    }
    current.frameId = null
    refresh(el)
  })
}

/** Wires a single `[data-ceruden-scroll-fade]` element and returns a cleanup callback. */
export function observeScrollFade(el: HTMLElement): () => void {
  const existing = wired.get(el)
  if (existing) {
    return existing.dispose
  }

  const onScroll = (): void => {
    schedule(el)
  }

  let resizeObserver: ResizeObserver | null = null
  const entry: WiredEntry = {
    sizes: {
      start: readSize(el, '--scroll-fade-start-size'),
      end: readSize(el, '--scroll-fade-end-size')
    },
    frameId: null,
    dispose: () => {
      const current = wired.get(el)
      if (!current) {
        return
      }
      if (current.frameId !== null) {
        cancelAnimationFrame(current.frameId)
      }
      el.removeEventListener('scroll', onScroll)
      resizeObserver?.disconnect()
      wired.delete(el)
    }
  }

  wired.set(el, entry)
  el.addEventListener('scroll', onScroll, { passive: true })
  if ('ResizeObserver' in globalThis) {
    resizeObserver = new ResizeObserver(() => {
      schedule(el)
    })
    resizeObserver.observe(el)
  }
  schedule(el)
  return entry.dispose
}

function wireSubtree(root: ParentNode, tracked: Set<HTMLElement>): void {
  for (const el of root.querySelectorAll<HTMLElement>(SCROLL_FADE_SELECTOR)) {
    observeScrollFade(el)
    tracked.add(el)
  }
}

function unwireSubtree(node: Element, scope: ParentNode, tracked: Set<HTMLElement>): void {
  const drop = (el: HTMLElement): void => {
    if (scope instanceof Node && scope.contains(el)) {
      return
    }
    wired.get(el)?.dispose()
    tracked.delete(el)
  }
  if (isHTMLElement(node) && node.hasAttribute(SCROLL_FADE_ATTR)) {
    drop(node)
  }
  for (const el of node.querySelectorAll<HTMLElement>(SCROLL_FADE_SELECTOR)) {
    drop(el)
  }
}

/** Content changes resize a scroller's extent without firing a scroll or resize event. */
function scrollerOf(node: Node): HTMLElement | null {
  let el: HTMLElement | null = isHTMLElement(node) ? node : node.parentElement
  while (el) {
    if (el.hasAttribute(SCROLL_FADE_ATTR)) {
      return el
    }
    el = el.parentElement
  }
  return null
}

/**
 * Observes a document or shadow root once and keeps every `[data-ceruden-scroll-fade]`
 * descendant's `--sf-start`, `--sf-end`, and `data-fade-active` updated.
 * Returns a disposer that disconnects the root's observer.
 */
export function initScrollFade(root?: ParentNode): () => void {
  if (!('document' in globalThis)) {
    return () => {}
  }

  const scope = root ?? document
  const existing = initializedRoots.get(scope)
  if (existing) {
    return existing
  }

  const tracked = new Set<HTMLElement>()
  wireSubtree(scope, tracked)
  let mutations: MutationObserver | null = null

  if ('MutationObserver' in globalThis) {
    mutations = new MutationObserver((records) => {
      for (const record of records) {
        for (const node of record.addedNodes) {
          if (!isElement(node)) {
            continue
          }
          if (isHTMLElement(node) && node.hasAttribute(SCROLL_FADE_ATTR)) {
            observeScrollFade(node)
            tracked.add(node)
          }
          wireSubtree(node, tracked)
        }
        for (const node of record.removedNodes) {
          if (isElement(node)) {
            unwireSubtree(node, scope, tracked)
          }
        }
        const targetScroller = scrollerOf(record.target)
        if (targetScroller) {
          schedule(targetScroller)
        }
        for (const node of record.addedNodes) {
          const scroller = scrollerOf(node)
          if (scroller) {
            schedule(scroller)
          }
        }
      }
    })
    mutations.observe(scope, { childList: true, subtree: true })
  }

  const dispose = (): void => {
    mutations?.disconnect()
    for (const el of tracked) {
      wired.get(el)?.dispose()
    }
    tracked.clear()
    for (const el of scope.querySelectorAll<HTMLElement>(SCROLL_FADE_SELECTOR)) {
      wired.get(el)?.dispose()
    }
    initializedRoots.delete(scope)
  }

  initializedRoots.set(scope, dispose)
  return dispose
}

/** React 19 ref callback that wires a single `[data-ceruden-scroll-fade]` element. */
export function useScrollFade<T extends HTMLElement = HTMLElement>(): (
  node: T | null
) => (() => void) | undefined {
  return useCallback((node: T | null) => (node ? observeScrollFade(node) : undefined), [])
}
