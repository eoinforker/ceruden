/** JSX element factory for the guest `ceruden` module. Elements are plain data until rendered. */

export const CERUDEN_ELEMENT = Symbol.for('ceruden.declarative.element')
export const Fragment = Symbol.for('ceruden.declarative.fragment')

export type CerudenProps = Record<string, unknown>
/** Loosely typed on purpose: author-facing prop types live in the published `ceruden` typings. */
export type CerudenComponent = (props: CerudenProps) => unknown
export type CerudenElementType = string | typeof Fragment | CerudenComponent

export type CerudenElement = {
  readonly $$typeof: typeof CERUDEN_ELEMENT
  readonly type: CerudenElementType
  readonly props: CerudenProps
  readonly key: string | undefined
}

export function isCerudenElement(value: unknown): value is CerudenElement {
  return (
    typeof value === 'object' &&
    value !== null &&
    '$$typeof' in value &&
    value.$$typeof === CERUDEN_ELEMENT
  )
}

function createElement(
  type: CerudenElementType,
  props: CerudenProps,
  key: unknown
): CerudenElement {
  return Object.freeze({
    $$typeof: CERUDEN_ELEMENT,
    type,
    props,
    key: key === undefined || key === null ? undefined : String(key)
  })
}

/** Automatic runtime (`jsx`/`jsxs`/`jsxDEV`): children arrive inside `props`. */
export function jsx(
  type: CerudenElementType,
  props: CerudenProps | null,
  key?: unknown
): CerudenElement {
  const { key: propKey, ...rest } = props ?? {}
  return createElement(type, rest, key ?? propKey)
}

/** Classic runtime (`h`, `jsxFactory`): children arrive as trailing arguments. */
export function h(
  type: CerudenElementType,
  props: CerudenProps | null,
  ...children: unknown[]
): CerudenElement {
  const { key, ...rest } = props ?? {}
  if (children.length > 0) {
    rest.children = children.length === 1 ? children[0] : children
  }
  return createElement(type, rest, key)
}
