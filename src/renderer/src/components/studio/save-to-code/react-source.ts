import { parse } from '@babel/parser'
import type { File, JSXElement, Node } from '@babel/types'

export type ReactSource = { code: string; file: File }

/** Null when the file does not parse, for instance mid-edit. */
export function parseReactSource(code: string, path: string): ReactSource | null {
  const typed = /\.tsx?$/i.test(path)
  try {
    const file = parse(code, {
      sourceType: 'module',
      allowReturnOutsideFunction: true,
      plugins: ['jsx', typed ? 'typescript' : 'flow', 'decorators-legacy']
    })
    return { code, file }
  } catch {
    return null
  }
}

function isNode(value: unknown): value is Node {
  return (
    typeof value === 'object' && value !== null && 'type' in value && typeof value.type === 'string'
  )
}

const NOT_CODE = new Set(['leadingComments', 'trailingComments', 'innerComments', 'tokens', 'loc'])

/** Visits every node with its ancestors, outermost first; returning true stops the walk. */
export function visitNodes(
  node: Node,
  visit: (node: Node, ancestors: readonly Node[]) => boolean | void,
  ancestors: readonly Node[] = []
): boolean {
  if (visit(node, ancestors) === true) {
    return true
  }
  const inside = [...ancestors, node]
  for (const [key, value] of Object.entries(node)) {
    if (NOT_CODE.has(key)) {
      continue
    }
    for (const child of Array.isArray(value) ? value : [value]) {
      if (isNode(child) && visitNodes(child, visit, inside)) {
        return true
      }
    }
  }
  return false
}

function componentName(node: Node): string | null {
  const id =
    node.type === 'FunctionDeclaration' || node.type === 'ClassDeclaration'
      ? node.id
      : node.type === 'VariableDeclarator'
        ? node.id
        : null
  return id?.type === 'Identifier' && /^[A-Z]/.test(id.name) ? id.name : null
}

/** The element whose tag opens exactly at this 1-based line and column, and the component it is in. */
export function findElementAt(
  source: ReactSource,
  line: number,
  column: number
): { element: JSXElement; component: string | null } | null {
  let found: { element: JSXElement; component: string | null } | null = null
  visitNodes(source.file, (node, ancestors) => {
    if (node.type !== 'JSXElement') {
      return false
    }
    const { loc, name } = node.openingElement
    const at = (place: typeof loc): boolean =>
      place?.start.line === line && place.start.column === column - 1
    if (!at(loc) && !at(name.loc)) {
      return false
    }
    found = {
      element: node,
      component: ancestors.map(componentName).find((name) => name !== null) ?? null
    }
    return true
  })
  return found
}
