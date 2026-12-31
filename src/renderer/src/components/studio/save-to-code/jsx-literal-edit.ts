import type { JSXAttribute, JSXElement, JSXOpeningElement } from '@babel/types'
import type { ManualEditStyles } from '../../../../../shared/studio'
import type { SaveRefusal } from './save-refusal'
import { editClassList } from './tailwind-class-edit'
import { tailwindUtilitiesFor, type TailwindSetup } from './tailwind-utilities'
import { findElementAt, type ReactSource } from './react-source'

export type SourceSplice = { start: number; end: number; text: string }

export type ElementEditRequest = {
  line: number
  column: number
  /** What the page shows, which must agree with the file before anything is written. */
  tagName: string
  pageClasses: string
  styles: Partial<ManualEditStyles>
  text?: { previous: string; value: string }
  /** Null when the project does not use Tailwind. */
  tailwind: TailwindSetup | null
}

export type ElementEditPlan =
  | { ok: true; splices: SourceSplice[]; component: string | null; at: number }
  | { ok: false; refusal: SaveRefusal }

type Planned = SourceSplice | { refusal: SaveRefusal }

function attributeNamed(opening: JSXOpeningElement, name: string): JSXAttribute[] {
  return opening.attributes.filter(
    (attribute): attribute is JSXAttribute =>
      attribute.type === 'JSXAttribute' &&
      attribute.name.type === 'JSXIdentifier' &&
      attribute.name.name === name
  )
}

/** The span between the quotes of a plain string, or null when code decides the value. */
function literalSpan(
  code: string,
  value: JSXAttribute['value'] | JSXElement['children'][number]
): { start: number; end: number; value: string } | null {
  const inner = value?.type === 'JSXExpressionContainer' ? value.expression : value
  if (
    inner?.start == null ||
    inner.end == null ||
    (inner.type !== 'StringLiteral' && inner.type !== 'TemplateLiteral')
  ) {
    return null
  }
  const start = inner.start + 1
  const end = inner.end - 1
  const raw = code.slice(start, end)
  if (inner.type === 'TemplateLiteral') {
    return inner.expressions.length > 0 || raw.includes('\\') ? null : { start, end, value: raw }
  }
  return value?.type === 'JSXExpressionContainer' && raw.includes('\\')
    ? null
    : { start, end, value: inner.value }
}

function inlineStyleTouches(
  opening: JSXOpeningElement,
  styles: Partial<ManualEditStyles>
): boolean {
  const roots = Object.keys(styles).map((prop) => /^[a-z]+/.exec(prop)?.[0] ?? prop)
  return attributeNamed(opening, 'style').some((attribute) => {
    const value =
      attribute.value?.type === 'JSXExpressionContainer' ? attribute.value.expression : null
    return (
      value?.type !== 'ObjectExpression' ||
      value.properties.some((property) => {
        const key = property.type === 'ObjectProperty' && !property.computed ? property.key : null
        return key?.type !== 'Identifier' || roots.some((root) => key.name.startsWith(root))
      })
    )
  })
}

function planClasses(
  code: string,
  opening: JSXOpeningElement,
  request: ElementEditRequest,
  tailwind: TailwindSetup
): Planned {
  const made = tailwindUtilitiesFor(request.styles, tailwind)
  if (!made.ok) {
    return { refusal: { code: 'unsupported', property: made.property } }
  }
  if (inlineStyleTouches(opening, request.styles)) {
    return { refusal: { code: 'inline-style' } }
  }
  const written = attributeNamed(opening, 'className')
  const spread = opening.attributes.findLastIndex((item) => item.type === 'JSXSpreadAttribute')
  if (written.length > 1 || spread > (written[0] ? opening.attributes.indexOf(written[0]) : -1)) {
    return { refusal: { code: 'computed-class' } }
  }
  if (!written[0]) {
    const at = opening.name.end
    const text = ` className="${made.utilities.join(' ')}"`
    return at == null ? { refusal: { code: 'stale' } } : { start: at, end: at, text }
  }
  const span = literalSpan(code, written[0].value)
  if (!span) {
    return { refusal: { code: 'computed-class' } }
  }
  const edited = editClassList(code.slice(span.start, span.end), made.utilities)
  return edited.ok
    ? { start: span.start, end: span.end, text: edited.classes }
    : { refusal: edited.refusal }
}

function flat(text: string): string {
  return text.replace(/\s+/g, ' ').trim()
}

const JSX_ESCAPES: Record<string, string> = {
  '<': '&lt;',
  '>': '&gt;',
  '{': '&#123;',
  '}': '&#125;'
}

function asJsxText(text: string): string {
  return flat(text)
    .replace(/&(?=#?\w+;)/g, '&amp;')
    .replace(/[<>{}]/g, (char) => JSX_ESCAPES[char] ?? char)
}

function planText(
  code: string,
  element: JSXElement,
  text: { previous: string; value: string }
): Planned {
  const meaningful = element.children.filter(
    (child) =>
      !(child.type === 'JSXText' && child.value.trim() === '' && /\n/.test(child.value)) &&
      !(child.type === 'JSXExpressionContainer' && child.expression.type === 'JSXEmptyExpression')
  )
  const only = meaningful.length === 1 ? meaningful[0] : undefined
  if (only?.type === 'JSXText' && only.start != null && only.end != null) {
    if (flat(only.value) !== flat(text.previous)) {
      return { refusal: { code: 'stale' } }
    }
    const raw = code.slice(only.start, only.end)
    const start = only.start + raw.length - raw.trimStart().length
    return { start, end: start + raw.trim().length, text: asJsxText(text.value) }
  }
  const span = only?.type === 'JSXExpressionContainer' ? literalSpan(code, only) : null
  if (!span) {
    return { refusal: { code: 'computed-text' } }
  }
  if (flat(span.value) !== flat(text.previous)) {
    return { refusal: { code: 'stale' } }
  }
  const quote = code[span.end]
  const escaped = flat(text.value).replace(
    quote === '`' ? /[\\`]|\$(?=\{)/g : quote === '"' ? /[\\"]/g : /[\\']/g,
    (char) => `\\${char}`
  )
  return { start: span.start, end: span.end, text: escaped }
}

function hasClasses(pageClasses: string, written: string): boolean {
  const shown = new Set(pageClasses.split(/\s+/))
  return written.split(/\s+/).every((name) => name === '' || shown.has(name))
}

/** Works out the exact characters to change for one picked element, or why that is not safe. */
export function planElementEdit(source: ReactSource, request: ElementEditRequest): ElementEditPlan {
  const refuse = (refusal: SaveRefusal): ElementEditPlan => ({ ok: false, refusal })
  const found = findElementAt(source, request.line, request.column)
  if (!found) {
    return refuse({ code: 'stale' })
  }
  const { openingElement: opening } = found.element
  const { name } = opening
  if (name.type !== 'JSXIdentifier' || /^[A-Z]/.test(name.name)) {
    const tag = source.code.slice(name.start ?? 0, name.end ?? 0)
    return refuse({ code: 'component-tag', tag })
  }
  const writtenClass = literalSpan(source.code, attributeNamed(opening, 'className')[0]?.value)
  if (
    name.name.toLowerCase() !== request.tagName.toLowerCase() ||
    (writtenClass && !hasClasses(request.pageClasses, writtenClass.value))
  ) {
    return refuse({ code: 'stale' })
  }
  const planned: Planned[] = []
  if (Object.keys(request.styles).length > 0) {
    planned.push(
      request.tailwind
        ? planClasses(source.code, opening, request, request.tailwind)
        : { refusal: { code: 'no-tailwind' } }
    )
  }
  if (request.text) {
    planned.push(planText(source.code, found.element, request.text))
  }
  const splices: SourceSplice[] = []
  for (const item of planned) {
    if ('refusal' in item) {
      return refuse(item.refusal)
    }
    splices.push(item)
  }
  return { ok: true, splices, component: found.component, at: opening.start ?? 0 }
}

/** Everything outside the splices, line endings included, stays byte for byte. */
export function applySplices(code: string, splices: readonly SourceSplice[]): string {
  let result = code
  for (const { start, end, text } of splices.toSorted((a, b) => b.start - a.start)) {
    result = `${result.slice(0, start)}${text}${result.slice(end)}`
  }
  return result
}
