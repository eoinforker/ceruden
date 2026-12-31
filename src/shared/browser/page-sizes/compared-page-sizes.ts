import type { BrowserViewportPresetId } from '../workspaces/browser-workspace-types'

export const COMPARED_PAGE_SIZES = [
  'mobile-m',
  'tablet',
  'laptop-l'
] as const satisfies readonly BrowserViewportPresetId[]

export type ComparedPageSize = (typeof COMPARED_PAGE_SIZES)[number]

export function isComparedPageSize(value: unknown): value is ComparedPageSize {
  return COMPARED_PAGE_SIZES.some((size) => size === value)
}

export function isDrawnPane(value: unknown): value is { width: number; height: number } {
  if (typeof value !== 'object' || value === null || !('width' in value && 'height' in value)) {
    return false
  }
  const { width, height } = value
  return typeof width === 'number' && typeof height === 'number' && width >= 1 && height >= 1
}
