// Deterministic anti-poisoning corroboration gate, statement-level partial folding,
// Unicode-aware token normalization (no naive English `-s` stripping), and tidy-up hysteresis.

export const MIN_CORROBORATION_SOURCES = 2
export const DEFAULT_MIN_TOKEN_OVERLAP = 0.5
export const MEMORY_SOFT_TARGET_BYTES = 8 * 1024
export const MEMORY_HARD_CAP_BYTES = 16 * 1024
export const MEMORY_TIDY_HYSTERESIS = 1.25
export const MEMORY_TIDY_TRIGGER_BYTES = Math.ceil(
  MEMORY_SOFT_TARGET_BYTES * MEMORY_TIDY_HYSTERESIS
)

const CAMEL_BOUNDARY = /(\p{Ll})(\p{Lu})/gu
const ACRONYM_BOUNDARY = /(\p{Lu})(\p{Lu}\p{Ll})/gu
const SEPARATOR_CHARS = /[_\-/\\.:;,!?()[\]{}<>"'`~@#$%^&*+=|]+/g
const WORD_FALLBACK = /[\p{L}\p{N}]+/gu
const CJK_OR_KANA = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u
const wordSegmenter =
  typeof Intl !== 'undefined' && typeof Intl.Segmenter === 'function'
    ? new Intl.Segmenter('und', { granularity: 'word' })
    : null

export type MemoryStatementInput = {
  id: string
  text: string
  origin: string
  /** Trusted human feedback bypasses the multi-source corroboration requirement. */
  trusted?: boolean
  /** Optional matcher grouping key; still requires token overlap to prevent claim laundering. */
  groupKey?: string
}

export type CorroborationOptions = {
  minSources?: number
  minOverlap?: number
  trustedOrigins?: ReadonlySet<string>
}

export type CorroboratedStatement = {
  id: string
  text: string
  origins: string[]
  reason: 'trusted_human' | 'multi_source'
  supportingIds: string[]
}

export type PendingMemoryStatement = {
  id: string
  text: string
  origins: string[]
  reason: 'insufficient_sources' | 'empty_content'
  missingSources: number
  /** Original input preserved for subsequent `foldCorroboratedMemory` passes. */
  input: MemoryStatementInput
}

export type CorroborationResult = {
  promoted: CorroboratedStatement[]
  pending: PendingMemoryStatement[]
}

export type MemoryTidyThresholdOptions = {
  softTargetBytes?: number
  hardCapBytes?: number
  hysteresis?: number
  force?: boolean
}

export type MemoryTidyThresholdDecision = {
  shouldRun: boolean
  reason: 'forced' | 'hard_cap' | 'hysteresis_exceeded' | 'below_threshold'
  triggerBytes: number
  softTargetBytes: number
  hardCapBytes: number
}

const INVISIBLE_ORIGIN_CHARS = /[\p{Cf}\p{Cc}]/gu

function normalizeOrigin(origin: string): string {
  return origin.normalize('NFKC').replace(INVISIBLE_ORIGIN_CHARS, '').trim().toLowerCase()
}

function compareCodeUnits(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0
}

/** Deterministic Unicode-aware tokenization preserving word endings (e.g. `status`, `class`). */
export function normalizeMemoryTokens(text: string): string[] {
  const prepared = text
    .normalize('NFKC')
    .replace(ACRONYM_BOUNDARY, '$1 $2')
    .replace(CAMEL_BOUNDARY, '$1 $2')
    .replace(SEPARATOR_CHARS, ' ')
    .toLowerCase()

  const rawTokens: string[] = []
  if (wordSegmenter) {
    for (const part of wordSegmenter.segment(prepared)) {
      if (part.isWordLike) {
        rawTokens.push(part.segment)
      }
    }
  } else {
    for (const match of prepared.matchAll(WORD_FALLBACK)) {
      rawTokens.push(match[0])
    }
  }

  return rawTokens.filter((token) => token.length >= 2 || CJK_OR_KANA.test(token))
}

/** Symmetric Sørensen–Dice overlap over unique normalized tokens in `[0, 1]`. */
export function computeTokenOverlap(left: ReadonlySet<string>, right: ReadonlySet<string>): number {
  if (left.size === 0 || right.size === 0) {
    return 0
  }
  const [smaller, larger] = left.size <= right.size ? [left, right] : [right, left]
  let shared = 0
  for (const token of smaller) {
    if (larger.has(token)) {
      shared += 1
    }
  }
  return (2 * shared) / (left.size + right.size)
}

type PreparedStatement = {
  input: MemoryStatementInput
  origin: string
  trusted: boolean
  tokens: Set<string>
}

function resolveTrustedOrigins(raw: ReadonlySet<string> | undefined): ReadonlySet<string> | null {
  if (!raw || raw.size === 0) {
    return null
  }
  return new Set(Array.from(raw, normalizeOrigin).filter(Boolean))
}

const finiteOption = (value: number | undefined, fallback: number): number =>
  typeof value === 'number' && Number.isFinite(value) ? value : fallback

/** Partitions statements into promoted vs pending (statement-level partial folding). */
export function corroborateMemoryStatements(
  statements: readonly MemoryStatementInput[],
  options: CorroborationOptions = {}
): CorroborationResult {
  const minSources = Math.max(
    1,
    Math.floor(finiteOption(options.minSources, MIN_CORROBORATION_SOURCES))
  )
  const minOverlap = Math.min(
    1,
    Math.max(Number.MIN_VALUE, finiteOption(options.minOverlap, DEFAULT_MIN_TOKEN_OVERLAP))
  )
  const trustedOrigins = resolveTrustedOrigins(options.trustedOrigins)

  const prepared: PreparedStatement[] = statements.map((input) => {
    const origin = normalizeOrigin(input.origin)
    const trusted =
      input.trusted === true || (origin.length > 0 && trustedOrigins?.has(origin) === true)
    return { input, origin, trusted, tokens: new Set(normalizeMemoryTokens(input.text)) }
  })

  const promoted: CorroboratedStatement[] = []
  const pending: PendingMemoryStatement[] = []

  for (let index = 0; index < prepared.length; index += 1) {
    const item = prepared[index]!
    const trimmed = item.input.text.trim()
    const ownOrigins = item.origin ? [item.origin] : []
    if (trimmed.length === 0 || item.tokens.size === 0) {
      pending.push({
        id: item.input.id,
        text: item.input.text,
        origins: ownOrigins,
        reason: 'empty_content',
        missingSources: minSources,
        input: item.input
      })
      continue
    }
    if (item.trusted) {
      promoted.push({
        id: item.input.id,
        text: trimmed,
        origins: ownOrigins,
        reason: 'trusted_human',
        supportingIds: [item.input.id]
      })
      continue
    }

    const origins = new Set<string>(ownOrigins)
    const supportingIds: string[] = [item.input.id]
    for (let otherIndex = 0; otherIndex < prepared.length; otherIndex += 1) {
      if (otherIndex === index) {
        continue
      }
      const other = prepared[otherIndex]!
      if (other.tokens.size === 0) {
        continue
      }
      if (
        item.input.groupKey !== undefined &&
        other.input.groupKey !== undefined &&
        item.input.groupKey !== other.input.groupKey
      ) {
        continue
      }
      if (computeTokenOverlap(item.tokens, other.tokens) >= minOverlap) {
        supportingIds.push(other.input.id)
        if (other.origin) {
          origins.add(other.origin)
        }
      }
    }

    const sortedOrigins = Array.from(origins).sort(compareCodeUnits)
    if (sortedOrigins.length >= minSources) {
      promoted.push({
        id: item.input.id,
        text: trimmed,
        origins: sortedOrigins,
        reason: 'multi_source',
        supportingIds
      })
    } else {
      pending.push({
        id: item.input.id,
        text: trimmed,
        origins: sortedOrigins,
        reason: 'insufficient_sources',
        missingSources: minSources - sortedOrigins.length,
        input: item.input
      })
    }
  }

  return { promoted, pending }
}

/** Merges previously pending statements with incoming observations without blocking siblings. */
export function foldCorroboratedMemory(
  existingPending: readonly MemoryStatementInput[],
  incoming: readonly MemoryStatementInput[],
  options: CorroborationOptions = {}
): { promoted: CorroboratedStatement[]; remainingPending: MemoryStatementInput[] } {
  const result = corroborateMemoryStatements([...existingPending, ...incoming], options)
  return {
    promoted: result.promoted,
    remainingPending: result.pending.map((entry) => entry.input)
  }
}

/** Evaluates whether a memory file has crossed the hysteresis or hard-cap tidy trigger. */
export function evaluateMemoryTidyThreshold(
  currentBytes: number,
  options: MemoryTidyThresholdOptions = {}
): MemoryTidyThresholdDecision {
  const softTargetBytes = Math.max(
    0,
    finiteOption(options.softTargetBytes, MEMORY_SOFT_TARGET_BYTES)
  )
  const hardCapBytes = Math.max(
    softTargetBytes,
    finiteOption(options.hardCapBytes, MEMORY_HARD_CAP_BYTES)
  )
  const hysteresis = Math.max(1, finiteOption(options.hysteresis, MEMORY_TIDY_HYSTERESIS))
  const rawTrigger = Math.ceil(softTargetBytes * hysteresis)
  const triggerBytes = Number.isFinite(rawTrigger)
    ? Math.min(hardCapBytes, rawTrigger)
    : hardCapBytes
  const safeBytes =
    currentBytes === Number.POSITIVE_INFINITY
      ? Number.POSITIVE_INFINITY
      : Number.isFinite(currentBytes) && currentBytes > 0
        ? currentBytes
        : 0

  if (options.force === true) {
    return { shouldRun: true, reason: 'forced', triggerBytes, softTargetBytes, hardCapBytes }
  }
  if (safeBytes >= hardCapBytes) {
    return { shouldRun: true, reason: 'hard_cap', triggerBytes, softTargetBytes, hardCapBytes }
  }
  if (safeBytes >= triggerBytes) {
    return {
      shouldRun: true,
      reason: 'hysteresis_exceeded',
      triggerBytes,
      softTargetBytes,
      hardCapBytes
    }
  }
  return {
    shouldRun: false,
    reason: 'below_threshold',
    triggerBytes,
    softTargetBytes,
    hardCapBytes
  }
}

/** Returns true when `currentBytes` reaches the 1.25× hysteresis threshold (10 KiB) or hard cap. */
export function shouldRunMemoryTidy(
  currentBytes: number,
  options: MemoryTidyThresholdOptions = {}
): boolean {
  return evaluateMemoryTidyThreshold(currentBytes, options).shouldRun
}
