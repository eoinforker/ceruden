// Adapted from can1357/oh-my-pi (MIT, see resources/licenses/oh-my-pi/LICENSE)
// and Ceruden design, hygiene, and open-weight runner modules.

import type { JuryLaneScore, JuryVerdict } from './jury'
import type { DtcgContrastCheck } from './token-types'

export type WorkspaceFindingKind =
  | 'raw_hex'
  | 'raw_color'
  | 'tailwind_arbitrary'
  | 'missing_aria'
  | 'clickable_non_interactive'
  | 'outline_none'
  | 'magic_z_index'
  | 'micro_text'
  | 'placeholder_copy'

export type WorkspaceFinding = {
  readonly kind: WorkspaceFindingKind
  readonly severity?: 'error' | 'warning'
  readonly file: string
  readonly line: number
  readonly snippet: string
  readonly hint?: string
}

export type WorkspaceDesignScan = {
  readonly scannedFiles: number
  readonly cssTokens: Record<string, string>
  readonly rawHexDrift: WorkspaceFinding[]
  readonly tailwindArbitrary: WorkspaceFinding[]
  readonly missingAria: WorkspaceFinding[]
  readonly layoutRisks: WorkspaceFinding[]
  readonly placeholderCopy: WorkspaceFinding[]
  readonly contrastChecks: DtcgContrastCheck[]
  readonly allFindings: WorkspaceFinding[]
  readonly baselineJury: JuryVerdict
}

export type DesignScanDiff = {
  readonly scoreBefore: number
  readonly scoreAfter: number
  readonly scoreDelta: number
  readonly hexDelta: number
  readonly a11yDelta: number
  readonly copyDelta: number
  readonly arbitraryDelta: number
  readonly layoutRiskDelta: number
  readonly blockerDelta: number
  readonly regressed: boolean
  readonly improved: boolean
  readonly laneDeltas: readonly {
    readonly lane: JuryLaneScore['lane']
    readonly before: number
    readonly after: number
    readonly delta: number
  }[]
  readonly summary: string
}

export const UI_FILE_EXTS = new Set([
  '.tsx',
  '.jsx',
  '.css',
  '.scss',
  '.astro',
  '.vue',
  '.svelte',
  '.html'
])
export const IGNORED_DIRS = new Set([
  'node_modules',
  '.git',
  'dist',
  'build',
  '.next',
  '.nuxt',
  '.svelte-kit',
  'coverage',
  '.perient',
  '.voveo',
  'target'
])

export const CSS_VAR_COLOR_DEF_RE =
  /(--[a-zA-Z0-9_-]+)\s*:\s*(#[0-9a-fA-F]{3,8}|(?:rgba?|hsla?)\([^)]+\))/g
export const RAW_HEX_RE = /(?<![&a-zA-Z0-9])#(?:[0-9a-fA-F]{6}|[0-9a-fA-F]{3})\b/g
export const RAW_RGB_HSL_RE = /\b(?:rgba?|hsla?)\(\s*\d+(?:\.\d+)?%?\s*[,\s]\s*\d+/i
export const TW_ARBITRARY_COLOR_RE =
  /\b(?:text|bg|border|ring|fill|stroke|outline|decoration|accent|caret|from|via|to|shadow|drop-shadow|divide|placeholder)-\[[^\]]*(?:#[0-9a-fA-F]{3,8}\b|(?:rgba?|hsla?|oklch|oklab)\([^)]+\))[^\]]*\]/i
export const TW_ARBITRARY_SPACING_RE =
  /\b(?:p|px|py|pt|pr|pb|pl|m|mx|my|mt|mr|mb|ml|gap|gap-x|gap-y|space-x|space-y|w|h|min-w|max-w|min-h|max-h|rounded|top|right|bottom|left|inset)-\[\d+(?:\.\d+)?(?:px|rem|em)\]/
export const TW_MAGIC_Z_RE = /\bz-\[(\d+)\]/
export const CSS_MAGIC_Z_RE = /\bz-index\s*:\s*(\d+)\b/i
export const TW_MICRO_TEXT_RE = /\btext-\[(\d+(?:\.\d+)?)px\]/
export const CSS_MICRO_TEXT_RE = /\b(?:font-size|fontSize)\s*[:=]\s*["']?(\d+(?:\.\d+)?)px\b/
export const TW_OUTLINE_NONE_RE = /\b(?:focus:)?outline-none\b/
export const CSS_OUTLINE_NONE_RE = /\boutline\s*:\s*(?:none|0)\b/i
export const CLICK_HANDLER_RE = /\b(?:onClick|onclick)\s*=|@click\s*=|\bon:click\s*=/
export const PLACEHOLDER_COPY_RE = /\b(?:lorem ipsum|click here|placeholder text|tbd)\b/i
