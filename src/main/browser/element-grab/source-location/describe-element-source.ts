import type { WebContents } from 'electron'
import type { BrowserGrabPayload } from '../../../../shared/browser/element-grab/browser-grab-types'
import { readDocPreviewGuestDocumentUrl } from '../../document-preview/doc-preview-guest-policy'
import { clampGrabPayload } from '../browser-grab-payload'
import { resolveElementSource } from './resolve-element-source'

const MAX_STACKS = 6
const MAX_STACK_LENGTH = 4_000

function readSourceStacks(raw: object): string[] {
  if (!('sourceStacks' in raw)) {
    return []
  }
  return Array.isArray(raw.sourceStacks)
    ? raw.sourceStacks
        .filter((stack): stack is string => typeof stack === 'string')
        .slice(0, MAX_STACKS)
        .map((stack) => stack.slice(0, MAX_STACK_LENGTH))
    : []
}

/** Clamps a picked element and, when the page is a dev build, names the file and line it came from. */
export async function clampGrabPayloadWithSource(
  guest: WebContents,
  raw: unknown
): Promise<BrowserGrabPayload | null> {
  const documentUrl = readDocPreviewGuestDocumentUrl(guest)
  const payload = clampGrabPayload(raw, documentUrl)
  if (!payload || payload.target.sourceFile || !raw || typeof raw !== 'object') {
    return payload
  }
  const stacks = readSourceStacks(raw)
  if (stacks.length === 0 || guest.isDestroyed()) {
    return payload
  }
  const { session } = guest
  const sourceFile = await resolveElementSource(stacks, guest.getURL(), (url, init) =>
    session.fetch(url, init)
  )
  return sourceFile
    ? clampGrabPayload({ ...raw, target: { ...payload.target, sourceFile } }, documentUrl)
    : payload
}
