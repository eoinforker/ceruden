import type { Node } from '@babel/types'
import { parseReactSource, visitNodes, type ReactSource } from './react-source'

const MODULE_ENDINGS = ['', '.tsx', '.jsx', '.ts', '.js', '/index.tsx', '/index.ts', '/index.js']

type Exports = { named: Set<string>; isDefault: boolean }

function mentions(node: Node | null | undefined, name: string): boolean {
  return node
    ? visitNodes(node, (inner) => inner.type === 'Identifier' && inner.name === name)
    : false
}

function exportsOf(source: ReactSource, component: string): Exports {
  const named = new Set<string>()
  let isDefault = false
  for (const statement of source.file.program.body) {
    if (statement.type === 'ExportDefaultDeclaration') {
      const made = statement.declaration
      isDefault =
        made.type === 'FunctionDeclaration' || made.type === 'ClassDeclaration'
          ? made.id?.name === component
          : mentions(made, component)
    } else if (statement.type === 'ExportNamedDeclaration') {
      const made = statement.declaration
      const names =
        made?.type === 'VariableDeclaration'
          ? made.declarations.map((item) => item.id)
          : made?.type === 'FunctionDeclaration' || made?.type === 'ClassDeclaration'
            ? [made.id]
            : []
      if (names.some((id) => id?.type === 'Identifier' && id.name === component)) {
        named.add(component)
      }
      for (const item of statement.source ? [] : statement.specifiers) {
        if (item.type === 'ExportSpecifier' && item.local.name === component) {
          const exported =
            item.exported.type === 'Identifier' ? item.exported.name : item.exported.value
          if (exported === 'default') {
            isDefault = true
          } else {
            named.add(exported)
          }
        }
      }
    }
  }
  return { named, isDefault }
}

function joinPath(folder: string, path: string): string {
  const parts = folder ? folder.split('/') : []
  for (const part of path.split('/')) {
    if (part === '..') {
      parts.pop()
    } else if (part !== '.' && part !== '') {
      parts.push(part)
    }
  }
  return parts.join('/')
}

const withoutEnding = (path: string): string => path.replace(/(?:\/index)?\.[jt]sx?$/, '')

/** Whether an import can mean `target`; an alias or a folder's index counts when its name fits. */
function pointsAt(from: string, imported: string, target: string, files: Set<string>): boolean {
  const targetParts = withoutEnding(target).split('/')
  if (imported.startsWith('.')) {
    const path = joinPath(from.split('/').slice(0, -1).join('/'), imported)
    const file = MODULE_ENDINGS.map((ending) => path + ending).find((name) => files.has(name))
    if (file === target || path === withoutEnding(target)) {
      return true
    }
    if (file && !/\/index\.[jt]sx?$/.test(file)) {
      return false
    }
  }
  const last =
    imported
      .replace(/\.[jt]sx?$/, '')
      .split('/')
      .at(-1) ?? ''
  return targetParts.includes(last)
}

function localNames(
  source: ReactSource,
  path: string,
  target: string,
  exported: Exports,
  files: Set<string>
): Set<string> {
  const names = new Set<string>()
  for (const statement of source.file.program.body) {
    if (
      statement.type !== 'ImportDeclaration' ||
      !pointsAt(path, statement.source.value, target, files)
    ) {
      continue
    }
    for (const item of statement.specifiers) {
      const imported =
        item.type === 'ImportSpecifier'
          ? item.imported.type === 'Identifier'
            ? item.imported.name
            : item.imported.value
          : null
      if (
        (item.type === 'ImportDefaultSpecifier' && exported.isDefault) ||
        (imported !== null && exported.named.has(imported)) ||
        (imported === 'default' && exported.isDefault)
      ) {
        names.add(item.local.name)
      }
    }
  }
  return names
}

function countTags(source: ReactSource, names: ReadonlySet<string>): number {
  let count = 0
  visitNodes(source.file, (node) => {
    if (
      node.type === 'JSXOpeningElement' &&
      node.name.type === 'JSXIdentifier' &&
      names.has(node.name.name)
    ) {
      count += 1
    }
  })
  return count
}

/** How many tags across the workspace render `component`, its own file included. */
export async function countComponentUses(args: {
  component: string
  target: string
  source: ReactSource
  /** Workspace files that mention the component. */
  files: readonly string[]
  read: (path: string) => Promise<string | null>
}): Promise<number> {
  const { component, target, source } = args
  const exported = exportsOf(source, component)
  let count = countTags(source, new Set([component]))
  if (exported.named.size === 0 && !exported.isDefault) {
    return count
  }
  const files = new Set([...args.files, target])
  for (const path of files) {
    const code = path === target ? null : await args.read(path)
    const parsed = code === null ? null : parseReactSource(code, path)
    if (parsed) {
      count += countTags(parsed, localNames(parsed, path, target, exported, files))
    }
  }
  return count
}
