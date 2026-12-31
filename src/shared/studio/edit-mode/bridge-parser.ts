// Adapted from nexu-io/open-design (Apache-2.0). Copyright 2026 Open Design contributors.
// Modified for Ceruden (2026): adapted to Electron webview / React 19 / Tailwind v4 tokens.
// See resources/licenses/open-design/LICENSE for full license text.

import { sanitizeCssValue } from './css-sanitize'
import {
  emptyManualEditStyles,
  MANUAL_EDIT_STYLE_PROPS,
  type ManualEditRect,
  type ManualEditStyles,
  type StudioBridgeAnchorCandidatePayload,
  type StudioBridgeMessage,
  type SelectedElementSnapshot
} from './types'

export const STUDIO_BRIDGE_PREFIX = '__CERUDEN_STUDIO__:'

const MAX_BRIDGE_MESSAGE_LENGTH = 262_144
const MAX_ANCHOR_CANDIDATES = 250
const MAX_SHORT_STRING_LENGTH = 512
const MAX_QUOTE_LENGTH = 256
const MAX_TEXT_LENGTH = 32_768

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function clampString(value: string, maxLen: number): string {
  return value.length > maxLen ? value.slice(0, maxLen) : value
}

function parseRect(value: unknown): ManualEditRect | null {
  if (!isRecord(value)) {
    return null
  }
  const { x, y, width, height } = value
  if (
    typeof x === 'number' &&
    typeof y === 'number' &&
    typeof width === 'number' &&
    typeof height === 'number' &&
    Number.isFinite(x) &&
    Number.isFinite(y) &&
    Number.isFinite(width) &&
    Number.isFinite(height)
  ) {
    return { x, y, width, height }
  }
  return null
}

function parseStyles(value: unknown): ManualEditStyles {
  const styles = emptyManualEditStyles()
  if (!isRecord(value)) {
    return styles
  }
  for (const prop of MANUAL_EDIT_STYLE_PROPS) {
    if (!Object.hasOwn(value, prop)) {
      continue
    }
    const raw = value[prop]
    if (typeof raw === 'string') {
      styles[prop] = sanitizeCssValue(raw) ?? ''
    }
  }
  return styles
}

function parseSnapshot(value: unknown): SelectedElementSnapshot | null {
  if (!isRecord(value)) {
    return null
  }
  const rect = parseRect(value.rect)
  if (
    !rect ||
    typeof value.id !== 'string' ||
    typeof value.selector !== 'string' ||
    typeof value.path !== 'string' ||
    typeof value.tagName !== 'string' ||
    typeof value.label !== 'string'
  ) {
    return null
  }
  const kind =
    value.kind === 'text' ||
    value.kind === 'link' ||
    value.kind === 'image' ||
    value.kind === 'container'
      ? value.kind
      : 'container'
  return {
    id: clampString(value.id, MAX_SHORT_STRING_LENGTH),
    selector: clampString(value.selector, MAX_SHORT_STRING_LENGTH),
    path: clampString(value.path, MAX_SHORT_STRING_LENGTH),
    tagName: clampString(value.tagName, MAX_SHORT_STRING_LENGTH),
    className:
      typeof value.className === 'string'
        ? clampString(value.className, MAX_SHORT_STRING_LENGTH)
        : '',
    label: clampString(value.label, MAX_SHORT_STRING_LENGTH),
    kind,
    text: typeof value.text === 'string' ? clampString(value.text, MAX_TEXT_LENGTH) : '',
    isTextLeaf: Boolean(value.isTextLeaf),
    rect,
    styles: parseStyles(value.styles),
    isLayoutContainer: Boolean(value.isLayoutContainer)
  }
}

function parseAnchorCandidate(value: unknown): StudioBridgeAnchorCandidatePayload | null {
  if (!isRecord(value)) {
    return null
  }
  const rect = parseRect(value.rect)
  if (
    !rect ||
    typeof value.elementId !== 'string' ||
    typeof value.selector !== 'string' ||
    typeof value.path !== 'string'
  ) {
    return null
  }
  return {
    elementId: clampString(value.elementId, MAX_SHORT_STRING_LENGTH),
    selector: clampString(value.selector, MAX_SHORT_STRING_LENGTH),
    path: clampString(value.path, MAX_SHORT_STRING_LENGTH),
    textQuote:
      typeof value.textQuote === 'string' ? clampString(value.textQuote, MAX_QUOTE_LENGTH) : '',
    textPrefix:
      typeof value.textPrefix === 'string' ? clampString(value.textPrefix, MAX_QUOTE_LENGTH) : '',
    textSuffix:
      typeof value.textSuffix === 'string' ? clampString(value.textSuffix, MAX_QUOTE_LENGTH) : '',
    rect
  }
}

/** Parse and validate a `console-message` string emitted by the webview bridge. */
export function parseBridgeConsoleMessage(
  rawMessage: string,
  expectedNonce: string
): StudioBridgeMessage | null {
  if (
    typeof rawMessage !== 'string' ||
    rawMessage.length > MAX_BRIDGE_MESSAGE_LENGTH ||
    !rawMessage.startsWith(STUDIO_BRIDGE_PREFIX)
  ) {
    return null
  }
  let parsed: unknown
  try {
    parsed = JSON.parse(rawMessage.slice(STUDIO_BRIDGE_PREFIX.length))
  } catch {
    return null
  }
  if (!isRecord(parsed) || parsed.nonce !== expectedNonce || typeof parsed.type !== 'string') {
    return null
  }
  switch (parsed.type) {
    case 'ready':
      return { nonce: expectedNonce, type: 'ready' }
    case 'clear':
      return { nonce: expectedNonce, type: 'clear' }
    case 'page-updated':
      return {
        nonce: expectedNonce,
        type: 'page-updated',
        unmatched: Array.isArray(parsed.unmatched)
          ? parsed.unmatched.filter((id): id is string => typeof id === 'string').slice(0, 100)
          : []
      }
    case 'select': {
      const element = parseSnapshot(parsed.element)
      return element ? { nonce: expectedNonce, type: 'select', element } : null
    }
    case 'text-commit':
      if (
        typeof parsed.targetId === 'string' &&
        typeof parsed.selector === 'string' &&
        typeof parsed.value === 'string'
      ) {
        return {
          nonce: expectedNonce,
          type: 'text-commit',
          targetId: clampString(parsed.targetId, MAX_SHORT_STRING_LENGTH),
          selector: clampString(parsed.selector, MAX_SHORT_STRING_LENGTH),
          value: clampString(parsed.value, MAX_TEXT_LENGTH)
        }
      }
      return null
    case 'comment-pin': {
      const base = parseAnchorCandidate(parsed.pin)
      if (!base || !isRecord(parsed.pin)) {
        return null
      }
      return {
        nonce: expectedNonce,
        type: 'comment-pin',
        pin: {
          ...base,
          label:
            typeof parsed.pin.label === 'string'
              ? clampString(parsed.pin.label, MAX_SHORT_STRING_LENGTH)
              : base.selector,
          relX:
            typeof parsed.pin.relX === 'number' && Number.isFinite(parsed.pin.relX)
              ? parsed.pin.relX
              : 0.5,
          relY:
            typeof parsed.pin.relY === 'number' && Number.isFinite(parsed.pin.relY)
              ? parsed.pin.relY
              : 0.5
        }
      }
    }
    case 'anchors': {
      if (!Array.isArray(parsed.candidates)) {
        return null
      }
      const candidates: StudioBridgeAnchorCandidatePayload[] = []
      for (
        let i = 0;
        i < parsed.candidates.length && candidates.length < MAX_ANCHOR_CANDIDATES;
        i += 1
      ) {
        const candidate = parseAnchorCandidate(parsed.candidates[i])
        if (candidate) {
          candidates.push(candidate)
        }
      }
      return { nonce: expectedNonce, type: 'anchors', candidates }
    }
    default:
      return null
  }
}
