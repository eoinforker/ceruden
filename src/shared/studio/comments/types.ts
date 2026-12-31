// Adapted from nexu-io/open-design (Apache-2.0). Copyright 2026 Open Design contributors.
// Modified for Ceruden (2026): adapted to Electron webview / React 19 / Tailwind v4 tokens.
// See resources/licenses/open-design/LICENSE for full license text.

import type { ManualEditRect } from '../edit-mode/types'

export type AnchorStatus = 'anchored' | 'stale' | 'lost'

export type CommentAnchor = {
  elementId?: string
  selector: string
  path: string
  label?: string
  textQuote: string
  textPrefix: string
  textSuffix: string
  relX: number
  relY: number
  rect?: ManualEditRect
}

export type CommentAnchorCandidate = {
  elementId?: string
  selector: string
  path: string
  textQuote: string
  textPrefix?: string
  textSuffix?: string
  rect?: ManualEditRect
}

export type AnchorResolution = {
  status: AnchorStatus
  candidate: CommentAnchorCandidate | null
  score: number
}

export type CommentReply = {
  id: string
  author: string
  body: string
  createdAt: number
}

export type CommentThread = {
  id: string
  workspaceId: string
  pageUrl: string
  number: number
  anchor: CommentAnchor
  status?: AnchorStatus
  body: string
  author: string
  resolved: boolean
  replies: CommentReply[]
  createdAt: number
  updatedAt: number
}
