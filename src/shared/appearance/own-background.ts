export const OWN_BACKGROUND_SCHEME = 'ceruden-background'

/** The person's own picture or video behind chats and terminals, copied into app storage. */
export type OwnBackground = {
  fileName: string
  kind: 'image' | 'video'
  label: string
  /** Background opacity before it was chosen, put back when it is removed. */
  opacityBefore?: number
}

export type OwnBackgroundSettings = {
  /** Wins over a theme's own background; null or absent shows the theme's. */
  ownBackground?: OwnBackground | null
}

export type OwnBackgroundFailure = 'tooLarge' | 'unreadable'

export type OwnBackgroundPick =
  | { kind: 'image'; bytes: ArrayBuffer; label: string }
  | { kind: 'video'; fileName: string; label: string }
  | { failed: OwnBackgroundFailure }

const FILE_NAME = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\.(webp|mp4|mov|webm)$/

/** Only names main minted: nothing here can name another folder. */
export function ownBackgroundMimeType(fileName: string): string | null {
  const extension = FILE_NAME.exec(fileName)?.[1]
  if (!extension) {
    return null
  }
  // Chromium refuses video/quicktime, but plays the same boxes as MP4.
  return extension === 'webp' ? 'image/webp' : extension === 'webm' ? 'video/webm' : 'video/mp4'
}

export function ownBackgroundUrl(fileName: string): string {
  return `${OWN_BACKGROUND_SCHEME}://own/${fileName}`
}

export function readOwnBackground(value: unknown): OwnBackground | null {
  if (typeof value !== 'object' || value === null) {
    return null
  }
  const { fileName, label, opacityBefore }: { [K in keyof OwnBackground]?: unknown } = value
  const mimeType = typeof fileName === 'string' ? ownBackgroundMimeType(fileName) : null
  if (typeof fileName !== 'string' || !mimeType) {
    return null
  }
  return {
    fileName,
    kind: mimeType === 'image/webp' ? 'image' : 'video',
    label: typeof label === 'string' ? label : '',
    ...(typeof opacityBefore === 'number' ? { opacityBefore } : {})
  }
}
