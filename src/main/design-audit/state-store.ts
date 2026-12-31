// Adapted from can1357/oh-my-pi (MIT, see resources/licenses/oh-my-pi/LICENSE)
// and Ceruden design, hygiene, and open-weight runner modules.

import * as crypto from 'node:crypto'
import * as fs from 'node:fs/promises'
import * as path from 'node:path'
import type { ClampedElement } from './privacy-scrub'

export type DesignAnnotation = {
  readonly id: string
  readonly label: string
  readonly pageUrl: string
  readonly selector: string
  readonly source?: { readonly file: string; readonly line: number }
  readonly note: string
  readonly styles?: Record<string, string>
  readonly deliveryState: 'pending' | 'delivering'
  readonly updatedAt: number
}

export type DesignMarkupShape = {
  readonly id: string
  readonly tool: 'arrow' | 'rect' | 'freehand' | 'callout'
  readonly label?: string
}

export type DesignGuide = {
  readonly axis: 'x' | 'y'
  readonly at: number
}

export type WorkspaceDesignState = {
  stageUrl: string
  detailMode: 'summary' | 'full'
  selection: ClampedElement[]
  annotations: DesignAnnotation[]
  markup: { readonly shapes: DesignMarkupShape[]; readonly note?: string } | null
  guides: DesignGuide[]
}

export const DEFAULT_STAGE_URL = 'http://127.0.0.1:29417'

export function createDefaultDesignState(): WorkspaceDesignState {
  return {
    stageUrl: process.env.CERUDEN_STAGE_URL || process.env.VOVEO_STAGE_URL || DEFAULT_STAGE_URL,
    detailMode: 'summary',
    selection: [],
    annotations: [],
    markup: null,
    guides: []
  }
}

export function designStatePath(cwd: string): string {
  return path.join(cwd, '.ceruden', 'design-state.json')
}

async function readDesignStateText(cwd: string): Promise<string> {
  try {
    return await fs.readFile(designStatePath(cwd), 'utf8')
  } catch (error) {
    if (!(error instanceof Error && 'code' in error && error.code === 'ENOENT')) {
      throw error
    }
    return await fs.readFile(path.join(cwd, '.voveo', 'design-state.json'), 'utf8')
  }
}

const fileWriteQueues = new Map<string, Promise<void>>()
let atomicWriteCounter = 0

export async function serializedFileOp<T>(filePath: string, op: () => Promise<T>): Promise<T> {
  const key = path.resolve(filePath)
  const prev = fileWriteQueues.get(key) ?? Promise.resolve()
  let release!: () => void
  const gate = new Promise<void>((resolve) => {
    release = resolve
  })
  const next = prev.then(() => gate)
  fileWriteQueues.set(key, next)
  await prev
  try {
    return await op()
  } finally {
    release()
    if (fileWriteQueues.get(key) === next) {
      fileWriteQueues.delete(key)
    }
  }
}

export async function atomicWriteJson(filePath: string, data: unknown): Promise<void> {
  await fs.mkdir(path.dirname(filePath), { recursive: true, mode: 0o700 })
  const existing = await fs.lstat(filePath).catch(() => null)
  if (existing && (existing.isSymbolicLink() || !existing.isFile())) {
    throw new Error('Refusing to overwrite symlink or non-regular file')
  }
  const seq = ++atomicWriteCounter
  const rand = crypto.randomBytes(6).toString('hex')
  const tmpPath = `${filePath}.${process.pid}.${Date.now()}.${seq}.${rand}.tmp`
  try {
    await fs.writeFile(tmpPath, `${JSON.stringify(data, null, 2)}\n`, {
      encoding: 'utf8',
      mode: 0o600,
      flag: 'wx'
    })
    if (process.platform !== 'win32') {
      await fs.chmod(tmpPath, 0o600)
    }
    await fs.rename(tmpPath, filePath)
  } catch (error) {
    await fs.rm(tmpPath, { force: true }).catch(() => {})
    throw error
  }
}

export async function loadDesignState(cwd: string): Promise<WorkspaceDesignState> {
  try {
    const raw = await readDesignStateText(cwd)
    const parsed: Partial<WorkspaceDesignState> = JSON.parse(raw)
    return {
      stageUrl:
        typeof parsed.stageUrl === 'string' ? parsed.stageUrl : createDefaultDesignState().stageUrl,
      detailMode: parsed.detailMode === 'full' ? 'full' : 'summary',
      selection: Array.isArray(parsed.selection) ? parsed.selection : [],
      annotations: Array.isArray(parsed.annotations)
        ? parsed.annotations.map((item) => ({ ...item, deliveryState: 'pending' }))
        : [],
      markup: parsed.markup ?? null,
      guides: Array.isArray(parsed.guides) ? parsed.guides : []
    }
  } catch {
    return createDefaultDesignState()
  }
}

export async function saveDesignState(cwd: string, state: WorkspaceDesignState): Promise<void> {
  const filePath = designStatePath(cwd)
  await serializedFileOp(filePath, () => atomicWriteJson(filePath, state))
}

export async function mutateDesignState(
  cwd: string,
  mutator: (
    state: WorkspaceDesignState
  ) => WorkspaceDesignState | void | Promise<WorkspaceDesignState | void>
): Promise<WorkspaceDesignState> {
  const filePath = designStatePath(cwd)
  return await serializedFileOp(filePath, async () => {
    const current = await loadDesignState(cwd)
    const updated = (await mutator(current)) ?? current
    await atomicWriteJson(filePath, updated)
    return updated
  })
}

export function formatAnnotationsMarkdown(
  state: WorkspaceDesignState,
  overrideMode?: 'summary' | 'full'
): string {
  const mode = overrideMode ?? state.detailMode
  if (state.annotations.length === 0 && !state.markup) {
    return '# Ceruden Design Annotations\n\nNo queued annotations. Run `/stage` to pick, annotate, or draw on your live app.'
  }
  const lines: string[] = [`# Ceruden Design Annotations (${state.annotations.length})`, '']
  for (let i = 0; i < state.annotations.length; i++) {
    const ann = state.annotations[i]!
    const where = ann.source ? `${ann.source.file}:${ann.source.line}` : ann.selector || ann.pageUrl
    lines.push(`${i + 1}. **${ann.label}** (\`${where}\`) — ${ann.note}`)
    if (mode === 'full' && ann.styles) {
      const pairs = Object.entries(ann.styles)
        .map(([k, v]) => `${k}: ${v}`)
        .join('; ')
      if (pairs) {
        lines.push(`   - Styles: \`${pairs}\``)
      }
    }
  }
  if (state.markup) {
    lines.push('')
    lines.push(`## Draw-on-Screenshot Markup (${state.markup.shapes.length} shapes)`)
    if (state.markup.note) {
      lines.push(`- Note: ${state.markup.note}`)
    }
  }
  return lines.join('\n')
}
