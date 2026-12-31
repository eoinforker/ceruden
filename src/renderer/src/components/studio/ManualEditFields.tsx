// Adapted from nexu-io/open-design (Apache-2.0). Copyright 2026 Open Design contributors.
// Modified for Ceruden (2026): adapted to Electron webview / React 19 / Tailwind v4 tokens.
// See resources/licenses/open-design/LICENSE for full license text.

import type React from 'react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { ChevronDown } from 'lucide-react'
import { cn } from '@/lib/class-names'
import { isImeOwnedKeyboardEvent } from '@/lib/text-input/ime/ime-composition-keyboard-event'
import { sanitizeCssValue } from '../../../../shared/studio'
import { isPaintableThemeColorValue } from '../../../../shared/theme/theme-color-value-policy'

const DRAFT_COMMIT_DEBOUNCE_MS = 200

function toColorInputValue(raw: string): string {
  const trimmed = raw.trim()
  if (/^#[0-9a-f]{6}$/i.test(trimmed)) {
    return trimmed
  }
  if (/^#[0-9a-f]{3}$/i.test(trimmed)) {
    return `#${trimmed[1]}${trimmed[1]}${trimmed[2]}${trimmed[2]}${trimmed[3]}${trimmed[3]}`
  }
  const rgb = trimmed.match(/^rgba?\(\s*(\d{1,3})[\s,]+(\d{1,3})[\s,]+(\d{1,3})/i)
  if (rgb) {
    const hex = (n: string): string =>
      Math.max(0, Math.min(255, Number(n)))
        .toString(16)
        .padStart(2, '0')
    return `#${hex(rgb[1])}${hex(rgb[2])}${hex(rgb[3])}`
  }
  return '#000000'
}

function stepCssNumeric(raw: string, delta: number, defaultUnit: string): string | null {
  const trimmed = raw.trim()
  if (trimmed === '') {
    return `${delta}${defaultUnit}`
  }
  const match = trimmed.match(/^(-?\d+(?:\.\d+)?)([a-z%]*)$/i)
  if (!match) {
    return null
  }
  const next = Math.round((Number(match[1]) + delta) * 100) / 100
  return `${next}${match[2] || defaultUnit}`
}

function isCommittableCssDraft(raw: string): boolean {
  const trimmed = raw.trim()
  return trimmed === '' || sanitizeCssValue(trimmed) !== null
}

function useDraftCssField(
  value: string,
  onCommit: (value: string) => void,
  allowRaw = false
): {
  draft: string
  handleChange: (next: string) => void
  handleFocus: () => void
  handleBlur: () => void
  commitNow: (next: string) => void
  revert: () => void
} {
  const [draft, setDraft] = useState(value)
  const focusedRef = useRef(false)
  const timerRef = useRef<number | null>(null)
  const onCommitRef = useRef(onCommit)
  const lastCommittedRef = useRef(value)

  useEffect(() => {
    onCommitRef.current = onCommit
  }, [onCommit])

  useEffect(() => {
    if (!focusedRef.current) {
      setDraft(value)
      lastCommittedRef.current = value
    }
  }, [value])

  const clearTimer = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current)
      timerRef.current = null
    }
  }, [])

  useEffect(() => clearTimer, [clearTimer])

  const commitIfChanged = useCallback(
    (candidate: string): boolean => {
      if (!allowRaw && !isCommittableCssDraft(candidate)) {
        return false
      }
      const next = allowRaw ? candidate : candidate.trim()
      if (next !== lastCommittedRef.current) {
        lastCommittedRef.current = next
        onCommitRef.current(next)
      }
      return true
    },
    [allowRaw]
  )

  const commitNow = useCallback(
    (next: string) => {
      clearTimer()
      setDraft(next)
      if (!commitIfChanged(next)) {
        setDraft(value)
      }
    },
    [clearTimer, commitIfChanged, value]
  )

  const handleChange = useCallback(
    (next: string) => {
      setDraft(next)
      clearTimer()
      if (allowRaw) {
        commitIfChanged(next)
        return
      }
      if (isCommittableCssDraft(next)) {
        timerRef.current = window.setTimeout(() => {
          timerRef.current = null
          commitIfChanged(next)
        }, DRAFT_COMMIT_DEBOUNCE_MS)
      }
    },
    [allowRaw, clearTimer, commitIfChanged]
  )

  const handleFocus = useCallback(() => {
    focusedRef.current = true
  }, [])

  const handleBlur = useCallback(() => {
    focusedRef.current = false
    clearTimer()
    const committed = commitIfChanged(draft)
    if (!committed || (!allowRaw && draft.trim() === '')) {
      setDraft(value)
      lastCommittedRef.current = value
    }
  }, [allowRaw, clearTimer, commitIfChanged, draft, value])

  const revert = useCallback(() => {
    clearTimer()
    setDraft(value)
  }, [clearTimer, value])

  return { draft, handleChange, handleFocus, handleBlur, commitNow, revert }
}

export function InspectorSection({
  heading,
  defaultOpen = true,
  children
}: {
  heading: string
  defaultOpen?: boolean
  children: React.ReactNode
}): React.JSX.Element {
  const [open, setOpen] = useState(defaultOpen)
  return (
    <section className="studio-section">
      <button
        type="button"
        className="studio-section-trigger"
        aria-expanded={open}
        onClick={() => setOpen((prev) => !prev)}
      >
        <span>{heading}</span>
        <ChevronDown className="studio-chevron size-3" data-open={open ? 'true' : 'false'} />
      </button>
      {open ? <div className="mt-2 flex flex-col gap-2">{children}</div> : null}
    </section>
  )
}

export function StyleTextField({
  fieldLabel,
  value,
  hint,
  mono = false,
  stepUnit,
  allowRaw = false,
  onChange
}: {
  fieldLabel: string
  value: string
  hint?: string
  mono?: boolean
  stepUnit?: string
  allowRaw?: boolean
  onChange: (value: string) => void
}): React.JSX.Element {
  const field = useDraftCssField(value, onChange, allowRaw)

  const handleKeyDown = (event: React.KeyboardEvent<HTMLInputElement>): void => {
    if (isImeOwnedKeyboardEvent(event)) {
      return
    }
    if (event.key === 'Enter') {
      field.commitNow(field.draft)
      return
    }
    if (event.key === 'Escape') {
      field.revert()
      event.currentTarget.blur()
      return
    }
    if (!stepUnit || (event.key !== 'ArrowUp' && event.key !== 'ArrowDown')) {
      return
    }
    const step = (event.shiftKey ? 8 : 1) * (event.key === 'ArrowUp' ? 1 : -1)
    const stepped = stepCssNumeric(field.draft, step, stepUnit)
    if (stepped !== null) {
      event.preventDefault()
      field.commitNow(stepped)
    }
  }

  return (
    <label className="min-w-0 flex-1">
      <span className="studio-field-label">{fieldLabel}</span>
      <input
        type="text"
        className={cn('studio-input', mono && 'studio-input-mono')}
        value={field.draft}
        placeholder={hint}
        onFocus={field.handleFocus}
        onBlur={field.handleBlur}
        onKeyDown={handleKeyDown}
        onChange={(event) => field.handleChange(event.target.value)}
      />
    </label>
  )
}

export function StyleSelectField({
  fieldLabel,
  value,
  options,
  onChange
}: {
  fieldLabel: string
  value: string
  options: readonly { value: string; name: string }[]
  onChange: (value: string) => void
}): React.JSX.Element {
  const known = options.some((opt) => opt.value === value)
  return (
    <label className="min-w-0 flex-1">
      <span className="studio-field-label">{fieldLabel}</span>
      <select
        className="studio-select"
        value={value}
        onChange={(event) => onChange(event.target.value)}
      >
        {!known && value ? <option value={value}>{value}</option> : null}
        {options.map((opt) => (
          <option key={opt.value} value={opt.value}>
            {opt.name}
          </option>
        ))}
      </select>
    </label>
  )
}

export function StyleColorField({
  fieldLabel,
  value,
  swatchAria,
  onChange
}: {
  fieldLabel: string
  value: string
  swatchAria: string
  onChange: (value: string) => void
}): React.JSX.Element {
  const field = useDraftCssField(value, onChange)
  const draftTrimmed = field.draft.trim()
  const valueTrimmed = value.trim()
  const swatchColor = isPaintableThemeColorValue(draftTrimmed)
    ? draftTrimmed
    : isPaintableThemeColorValue(valueTrimmed)
      ? valueTrimmed
      : 'transparent'
  const swatchStyle: React.CSSProperties & Record<`--${string}`, string> = {
    '--ceruden-swatch': swatchColor
  }

  const handleKeyDown = (event: React.KeyboardEvent<HTMLInputElement>): void => {
    if (isImeOwnedKeyboardEvent(event)) {
      return
    }
    if (event.key === 'Enter') {
      field.commitNow(field.draft)
    } else if (event.key === 'Escape') {
      field.revert()
      event.currentTarget.blur()
    }
  }

  return (
    <div className="min-w-0 flex-1">
      <span className="studio-field-label">{fieldLabel}</span>
      <div className="studio-color-row">
        <span className="studio-swatch" style={swatchStyle}>
          <input
            type="color"
            className="studio-swatch-input"
            aria-label={swatchAria}
            value={toColorInputValue(swatchColor === 'transparent' ? '' : swatchColor)}
            onChange={(event) => field.commitNow(event.target.value)}
          />
        </span>
        <input
          type="text"
          className="studio-input studio-input-mono"
          aria-label={fieldLabel}
          value={field.draft}
          onFocus={field.handleFocus}
          onBlur={field.handleBlur}
          onKeyDown={handleKeyDown}
          onChange={(event) => field.handleChange(event.target.value)}
        />
      </div>
    </div>
  )
}

function SpacingQuadInput({
  ariaLabel,
  axis,
  value,
  onCommit
}: {
  ariaLabel: string
  axis: string
  value: string
  onCommit: (value: string) => void
}): React.JSX.Element {
  const field = useDraftCssField(value, onCommit)
  return (
    <label className="studio-quad-cell">
      <input
        type="text"
        className="studio-input studio-quad-input studio-input-mono"
        aria-label={ariaLabel}
        value={field.draft}
        onFocus={field.handleFocus}
        onBlur={field.handleBlur}
        onKeyDown={(event) => {
          if (isImeOwnedKeyboardEvent(event)) {
            return
          }
          if (event.key === 'Enter') {
            field.commitNow(field.draft)
            return
          }
          if (event.key === 'Escape') {
            field.revert()
            event.currentTarget.blur()
            return
          }
          if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') {
            return
          }
          const delta = (event.shiftKey ? 4 : 1) * (event.key === 'ArrowUp' ? 1 : -1)
          const stepped = stepCssNumeric(field.draft, delta, 'px')
          if (stepped !== null) {
            event.preventDefault()
            field.commitNow(stepped)
          }
        }}
        onChange={(event) => field.handleChange(event.target.value)}
      />
      <span className="studio-quad-axis">{axis}</span>
    </label>
  )
}

export function SpacingQuadBox({
  fieldLabel,
  values,
  axes,
  onSideChange
}: {
  fieldLabel: string
  values: { top: string; right: string; bottom: string; left: string }
  axes: { top: string; right: string; bottom: string; left: string }
  onSideChange: (side: 'top' | 'right' | 'bottom' | 'left', value: string) => void
}): React.JSX.Element {
  const sides: ('top' | 'right' | 'bottom' | 'left')[] = ['top', 'right', 'bottom', 'left']
  return (
    <div>
      <span className="studio-field-label">{fieldLabel}</span>
      <div className="studio-quad">
        {sides.map((side) => (
          <SpacingQuadInput
            key={side}
            ariaLabel={`${fieldLabel} ${axes[side]}`}
            axis={axes[side]}
            value={values[side]}
            onCommit={(next) => onSideChange(side, next)}
          />
        ))}
      </div>
    </div>
  )
}
