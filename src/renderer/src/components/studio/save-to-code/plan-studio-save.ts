import { structuredPatch } from 'diff'
import {
  matchPageSourceFiles,
  parsePageSource
} from '../../../../../shared/browser/element-grab/page-source-file'
import type { ElementSource } from '../../../../../shared/browser/element-grab/element-source-label'
import type { CollapsedTargetEdits } from '../../../../../shared/studio'
import { countComponentUses } from './component-usage'
import { applySplices, planElementEdit, type SourceSplice } from './jsx-literal-edit'
import { parseReactSource, type ReactSource } from './react-source'
import type { SaveRefusal } from './save-refusal'
import type { SourceAccess } from './source-access'
import { readTailwindSetup } from './tailwind-project'
import type { TailwindSetup } from './tailwind-utilities'

export type PageElement = { tagName: string; classes: string }

/** One changed line, split so the part that changed can stand out. */
export type DiffLine = { kind: 'added' | 'removed'; before: string; changed: string; after: string }

export type PlannedFile = {
  path: string
  before: string
  after: string
  diff: DiffLine[]
  targetIds: string[]
}

export type SharedUse = { kind: 'component' | 'page'; name: string; count: number }

export type RefusedEdit = { targetId: string; label: string; refusal: SaveRefusal }

export type StudioSavePlan = {
  files: PlannedFile[]
  refused: RefusedEdit[]
  shared: SharedUse[]
}

/** The stretch that differs between an old line and the line that replaced it. */
function changedSpan(line: string, other: string): [number, number] {
  let start = 0
  while (start < line.length && line[start] === other[start]) {
    start += 1
  }
  let end = 0
  while (
    end < line.length - start &&
    end < other.length - start &&
    line.at(-1 - end) === other.at(-1 - end)
  ) {
    end += 1
  }
  return [start, line.length - end]
}

export function diffLines(before: string, after: string): DiffLine[] {
  return structuredPatch('a', 'b', before, after, '', '', { context: 0 }).hunks.flatMap((hunk) => {
    const texts = (sign: string): string[] =>
      hunk.lines
        .filter((line) => line.startsWith(sign))
        .map((line) => line.slice(1).replace(/\r$/, ''))
    const removed = texts('-')
    const added = texts('+')
    const paired = removed.length === added.length
    const lines = (kind: DiffLine['kind'], own: string[], others: string[]): DiffLine[] =>
      own.map((text, at) => {
        const [start, end] = paired ? changedSpan(text, others[at] ?? '') : [0, 0]
        return {
          kind,
          before: text.slice(0, start).trimStart(),
          changed: text.slice(start, end),
          after: text.slice(end)
        }
      })
    return [...lines('removed', removed, added), ...lines('added', added, removed)]
  })
}

type OpenFile = {
  path: string
  source: ReactSource
  tailwind: TailwindSetup | null
  splices: SourceSplice[]
  /** Where each edited element starts, so one line is not given two different edits. */
  starts: Map<number, string>
  targetIds: string[]
}

/** Decides every write before any file is touched; what cannot be written exactly is refused. */
export async function planStudioSave(args: {
  access: SourceAccess
  edits: readonly CollapsedTargetEdits[]
  sourceOf: (targetId: string) => ElementSource | undefined
  pageElement: (targetId: string) => PageElement | undefined
  remPx: number
}): Promise<StudioSavePlan> {
  const { access } = args
  const texts = new Map<string, Promise<string | null>>()
  const readText = (path: string): Promise<string | null> => {
    const pending =
      texts.get(path) ??
      access.read(path).then(
        (file) => file.content,
        () => null
      )
    texts.set(path, pending)
    return pending
  }
  const opened = new Map<string, OpenFile | SaveRefusal>()
  const refused: RefusedEdit[] = []
  const shared: SharedUse[] = []

  const open = async (path: string): Promise<OpenFile | SaveRefusal> => {
    const known = opened.get(path)
    if (known) {
      return known
    }
    const code = await readText(path)
    const source = code === null ? null : parseReactSource(code, path)
    const made: OpenFile | SaveRefusal = access.hasUnsavedEdits(path)
      ? { code: 'unsaved' }
      : source
        ? {
            path,
            source,
            tailwind: await readTailwindSetup(access, readText, path, args.remPx),
            splices: [],
            starts: new Map(),
            targetIds: []
          }
        : { code: 'unreadable' }
    opened.set(path, made)
    return made
  }

  const planOne = async (edit: CollapsedTargetEdits): Promise<SaveRefusal | null> => {
    const written = args.sourceOf(edit.targetId)
    const place = written && parsePageSource(written.source)
    const page = args.pageElement(edit.targetId)
    if (!written || !place || !page) {
      return { code: 'no-place' }
    }
    if (!/\.[jt]sx?$/i.test(place.path)) {
      return { code: 'not-react' }
    }
    if (place.line === null || place.column === null) {
      return { code: 'no-place' }
    }
    const path = await locateFile(access, place)
    if (typeof path !== 'string') {
      return path
    }
    const file = await open(path)
    if ('code' in file) {
      return file
    }
    const plan = planElementEdit(file.source, {
      line: place.line,
      column: place.column,
      tagName: page.tagName,
      pageClasses: page.classes,
      styles: edit.styles,
      ...(edit.text ? { text: edit.text } : {}),
      tailwind: file.tailwind
    })
    if (!plan.ok) {
      return plan.refusal
    }
    const wanted = JSON.stringify(plan.splices)
    const earlier = file.starts.get(plan.at)
    if (earlier !== undefined && earlier !== wanted) {
      return { code: 'same-element' }
    }
    if (earlier === undefined) {
      file.starts.set(plan.at, wanted)
      file.splices.push(...plan.splices)
    }
    file.targetIds.push(edit.targetId)
    const uses = plan.component ? await countUses(access, file, plan.component, readText) : 0
    if (plan.component && uses > 1) {
      addShared(shared, { kind: 'component', name: plan.component, count: uses })
    } else if (written.sameSourceCount > 1) {
      addShared(shared, { kind: 'page', name: edit.label, count: written.sameSourceCount })
    }
    return null
  }

  for (const edit of args.edits) {
    const refusal = await planOne(edit)
    if (refusal) {
      refused.push({ targetId: edit.targetId, label: edit.label, refusal })
    }
  }
  const files = [...opened.values()].flatMap((file) => {
    if ('code' in file || file.splices.length === 0) {
      return []
    }
    const after = applySplices(file.source.code, file.splices)
    const before = file.source.code
    return [
      { path: file.path, before, after, diff: diffLines(before, after), targetIds: file.targetIds }
    ]
  })
  return { files, refused, shared }
}

function addShared(shared: SharedUse[], use: SharedUse): void {
  if (!shared.some((known) => known.kind === use.kind && known.name === use.name)) {
    shared.push(use)
  }
}

async function locateFile(
  access: SourceAccess,
  place: { path: string; absolute: boolean; line: number | null; column: number | null }
): Promise<string | SaveRefusal> {
  if (place.absolute) {
    // Another checkout can hold the same file, so a full path is never matched by its ending.
    return access.read(place.path).then(
      (file) => file.relativePath,
      (): SaveRefusal => ({ code: 'other-folder' })
    )
  }
  const files = await access.list(place.path.split('/').at(-1) ?? '')
  const matches = matchPageSourceFiles(files, place)
  return matches.length > 1
    ? { code: 'ambiguous-file' }
    : (matches[0]?.replaceAll('\\', '/') ?? { code: 'missing-file' })
}

async function countUses(
  access: SourceAccess,
  file: OpenFile,
  component: string,
  readText: (path: string) => Promise<string | null>
): Promise<number> {
  const base =
    file.path
      .replace(/(?:\/index)?\.[jt]sx?$/, '')
      .split('/')
      .at(-1) ?? component
  const pattern = `\\b${component}\\b|/${base.replace(/[^\w-]/g, '.')}['"]`
  const files = await access.search(pattern, '*.tsx,*.jsx,*.js,*.ts').catch(() => [])
  return countComponentUses({
    component,
    target: file.path,
    source: file.source,
    files,
    read: readText
  })
}
