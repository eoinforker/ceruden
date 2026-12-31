export type PreviewVariantId =
  | 'baseline-dark'
  | 'baseline-light'
  | 'daylight'
  | 'hazel'
  | 'split'
  | 'north'

export type StudioPreviewPalette = {
  isDarkSheet: boolean
  isHazel: boolean
  isNorth: boolean
  border: string
  panelBg: string
  fieldBg: string
  canvasBg: string
  cardBg: string
  accentBg: string
  accentFg: string
  guideColor: string
  pinColor: string
  pinFg: string
}

export function getStudioPreviewPalette(variant: PreviewVariantId): StudioPreviewPalette {
  const isHazel = variant === 'hazel'
  const isNorth = variant === 'north'
  const isDarkSheet = variant === 'baseline-dark' || isHazel || isNorth
  return {
    isDarkSheet,
    isHazel,
    isNorth,
    border: isHazel
      ? 'rgb(167 206 232 / 0.1)'
      : isNorth
        ? 'rgb(153 218 238 / 0.12)'
        : isDarkSheet
          ? 'rgb(255 255 255 / 0.08)'
          : 'rgb(38 32 20 / 0.09)',
    panelBg: isHazel ? '#0e1519' : isNorth ? '#0b161b' : isDarkSheet ? '#121214' : '#fcfbf8',
    fieldBg: isHazel ? '#151e24' : isNorth ? '#112228' : isDarkSheet ? '#1c1d20' : '#f2efe9',
    canvasBg: isHazel ? '#11181c' : isNorth ? '#0e1b20' : isDarkSheet ? '#161719' : '#f5f2eb',
    cardBg: isHazel ? '#172027' : isNorth ? '#13242b' : isDarkSheet ? '#1e2024' : '#ffffff',
    accentBg: isHazel ? '#0a6496' : isNorth ? '#15404d' : '#0a6496',
    accentFg: isHazel ? '#67c6ff' : isNorth ? '#c8f0fc' : '#f6f9fc',
    guideColor: isHazel ? '#67c6ff' : isNorth ? '#99daee' : '#0a6496',
    pinColor: isHazel ? '#f09e65' : '#b55014',
    pinFg: isHazel ? '#0f1519' : '#ffffff'
  }
}
