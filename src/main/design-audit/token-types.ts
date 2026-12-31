// Adapted from can1357/oh-my-pi (MIT, see resources/licenses/oh-my-pi/LICENSE)
// and Ceruden design, hygiene, and open-weight runner modules.

export type ContrastPair = {
  readonly foreground: string
  readonly background: string
  readonly minRatio?: number
  readonly label?: string
}

export type WcagContrastResult = {
  readonly foreground: string
  readonly background: string
  readonly ratio: number
  readonly aaNormal: boolean
  readonly aaLarge: boolean
  readonly aaaNormal: boolean
  readonly aaaLarge: boolean
  readonly suggestedFg?: string
}

export type DtcgIssue = {
  readonly severity: 'error' | 'warning'
  readonly code:
    | 'invalid_hex'
    | 'broken_alias'
    | 'alias_cycle'
    | 'contrast_fail'
    | 'duplicate_value'
  readonly path: string
  readonly message: string
}

export type DtcgContrastCheck = {
  readonly label: string
  readonly foreground: string
  readonly background: string
  readonly ratio: number
  readonly pass: boolean
  readonly aaLarge?: boolean
  readonly aaaNormal?: boolean
  readonly suggestedFg?: string
  readonly inferred?: boolean
}

export type DtcgAuditReport = {
  readonly tokenCount: number
  readonly valid: boolean
  readonly issues: DtcgIssue[]
  readonly contrastChecks: DtcgContrastCheck[]
}

export type DtcgExtractionResult = {
  readonly document: Record<string, unknown>
  readonly tokenCount: number
  readonly scannedFiles: number
  readonly sourceFiles: string[]
  readonly groups: {
    readonly color: number
    readonly spacing: number
    readonly radius: number
    readonly fontSize: number
    readonly fontFamily: number
    readonly shadow: number
  }
}
