import type { OwnBackgroundPick } from '../../../shared/appearance/own-background'

export type OwnBackgroundApi = {
  pick: () => Promise<OwnBackgroundPick | null>
  saveImage: (bytes: ArrayBuffer) => Promise<string>
  discard: (fileName: string) => Promise<void>
}
