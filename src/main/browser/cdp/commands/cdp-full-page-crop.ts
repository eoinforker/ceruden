import type {
  BrowserScreenshotCropInfo,
  BrowserScreenshotCropReason
} from '../../../../shared/browser/runtime/runtime-browser-inspect-contracts'

export type TileSpan = { start: number; length: number; offset: number; size: number }

export type FullPageScreenshotResult = {
  data: string
  format: 'png' | 'jpeg'
  cropped: boolean
  cropInfo?: BrowserScreenshotCropInfo
}

export function buildFullPageCropInfo(
  reason: BrowserScreenshotCropReason,
  originalWidth: number,
  originalHeight: number,
  columns: TileSpan[],
  rows: TileSpan[],
  outputWidth: number,
  outputHeight: number
): BrowserScreenshotCropInfo {
  const lastCol = columns.at(-1)
  const lastRow = rows.at(-1)
  const capturedWidth = lastCol ? lastCol.start + lastCol.length : 0
  const capturedHeight = lastRow ? lastRow.start + lastRow.length : 0
  const truncated = capturedWidth < originalWidth || capturedHeight < originalHeight
  const note = truncated
    ? `Cropped to ${capturedWidth}x${capturedHeight}px of ${originalWidth}x${originalHeight}px CSS (${outputWidth}x${outputHeight}px output; ${reason} limit).`
    : `Capped to ${outputWidth}x${outputHeight}px output for ${originalWidth}x${originalHeight}px CSS page (${reason} limit; downscaled to fit).`
  return {
    reason,
    note,
    originalWidth,
    originalHeight,
    capturedWidth,
    capturedHeight,
    outputWidth,
    outputHeight
  }
}

export function finalizeTilePlanBudget(input: {
  originX: number
  originY: number
  scale: number
  totalWidth: number
  totalHeight: number
  columns: TileSpan[]
  rows: TileSpan[]
  surfacePresent: boolean
  maxTiles: number
  hitPixelBudget: boolean
  hitEdgeBudget: boolean
  hitTileBudget: boolean
}): {
  originX: number
  originY: number
  scale: number
  columns: TileSpan[]
  rows: TileSpan[]
  cropped: boolean
  cropInfo?: BrowserScreenshotCropInfo
} {
  let columns = input.columns
  let rows = input.rows
  let truncatedByTiles = false
  if (!input.surfacePresent && columns.length * rows.length > input.maxTiles) {
    truncatedByTiles = true
    if (columns.length > input.maxTiles) {
      columns = columns.slice(0, input.maxTiles)
    }
    rows = rows.slice(0, Math.max(1, Math.floor(input.maxTiles / columns.length)))
  }
  const outputWidth = columns.reduce((sum, column) => sum + column.size, 0)
  const outputHeight = rows.reduce((sum, row) => sum + row.size, 0)
  const cropped = input.hitPixelBudget || input.hitEdgeBudget || input.hitTileBudget
  const reason: BrowserScreenshotCropReason | undefined = truncatedByTiles
    ? 'tile_budget'
    : input.hitPixelBudget
      ? 'pixel_budget'
      : input.hitEdgeBudget
        ? 'edge_budget'
        : input.hitTileBudget
          ? 'tile_budget'
          : undefined
  return {
    originX: input.originX,
    originY: input.originY,
    scale: input.scale,
    columns,
    rows,
    cropped,
    ...(cropped && reason
      ? {
          cropInfo: buildFullPageCropInfo(
            reason,
            input.totalWidth,
            input.totalHeight,
            columns,
            rows,
            outputWidth,
            outputHeight
          )
        }
      : {})
  }
}
