import type { GitStatusEntry } from '../../../../shared/git/status/git-status-types'
import type { OpenFile } from '@/store/slices/editor/types/open-file'
import { inferVisualArtifactKind, type VisualArtifactItem } from './visual-artifact-model'

export type LocalWorkspaceArtifactAction =
  | { readonly kind: 'open-file'; readonly fileId: string; readonly worktreeId: string }
  | { readonly kind: 'open-diff'; readonly worktreeId: string; readonly worktreePath?: string }

export type LocalWorkspaceArtifactEntry = {
  readonly item: VisualArtifactItem
  readonly action: LocalWorkspaceArtifactAction
}

const PREVIEWABLE_FILE_EXT = /\.(?:md|mdx|markdown|html?|svg|png|jpe?g|webp|gif|avif|diff|patch)$/i
const MAX_DIFF_PREVIEW_LINES = 18
const MAX_LOCAL_OPEN_FILE_ARTIFACTS = 12

function statusLetter(entry: GitStatusEntry): string {
  if (entry.conflictKind) {
    return 'U'
  }
  switch (entry.status) {
    case 'added':
      return 'A'
    case 'deleted':
      return 'D'
    case 'renamed':
      return 'R'
    case 'copied':
      return 'C'
    case 'untracked':
      return '?'
    case 'modified':
      return 'M'
  }
}

function fileDisplayName(file: Pick<OpenFile, 'relativePath' | 'filePath' | 'mode'>): string {
  const raw = file.relativePath || file.filePath
  if (!raw) {
    return file.mode === 'diff' ? 'Uncommitted changes' : 'Untitled'
  }
  const segments = raw.split(/[\\/]/)
  return segments.at(-1) || raw
}

function classifyOpenFileArtifactKind(
  file: Pick<OpenFile, 'mode' | 'relativePath' | 'filePath'>
): VisualArtifactItem['kind'] | null {
  if (file.mode === 'diff' || file.mode === 'conflict-review') {
    return 'diff'
  }
  if (file.mode === 'markdown-preview') {
    return 'markdown'
  }
  const name = file.relativePath || file.filePath
  if (!PREVIEWABLE_FILE_EXT.test(name)) {
    return null
  }
  return inferVisualArtifactKind('', name, fileDisplayName(file))
}

function buildDiffPreviewText(
  entries: readonly GitStatusEntry[],
  workspaceLabel: string | undefined
): string {
  const heading = workspaceLabel
    ? `${workspaceLabel} · ${entries.length} changed ${entries.length === 1 ? 'file' : 'files'}`
    : `${entries.length} changed ${entries.length === 1 ? 'file' : 'files'}`
  const lines = entries
    .slice(0, MAX_DIFF_PREVIEW_LINES)
    .map((entry) => `${statusLetter(entry)}  ${entry.path}`)
  if (entries.length > MAX_DIFF_PREVIEW_LINES) {
    lines.push(`… +${entries.length - MAX_DIFF_PREVIEW_LINES} more`)
  }
  return [heading, '', ...lines].join('\n')
}

export function buildLocalWorkspaceArtifacts(args: {
  readonly activeWorktreeId: string | null
  readonly activeWorkspaceName?: string
  readonly activeWorktreePath?: string
  readonly activeGitEntries: readonly GitStatusEntry[]
  readonly openFiles: readonly OpenFile[]
  readonly nowIso: string
}): readonly LocalWorkspaceArtifactEntry[] {
  const {
    activeWorktreeId,
    activeWorkspaceName,
    activeWorktreePath,
    activeGitEntries,
    openFiles,
    nowIso
  } = args

  const entries: LocalWorkspaceArtifactEntry[] = []
  const seenSlugs = new Set<string>()

  if (activeWorktreeId && activeGitEntries.length > 0) {
    const slug = `local-diff:${activeWorktreeId}`
    seenSlugs.add(slug)
    const countLabel =
      activeGitEntries.length === 1 ? '1 changed file' : `${activeGitEntries.length} changed files`
    entries.push({
      item: {
        id: `local:diff:${activeWorktreeId}`,
        slug,
        title: activeWorkspaceName ? `${activeWorkspaceName} diff` : 'Working tree diff',
        kind: 'diff',
        updatedAt: nowIso,
        fileName: countLabel,
        previewText: buildDiffPreviewText(activeGitEntries, activeWorkspaceName)
      },
      action: {
        kind: 'open-diff',
        worktreeId: activeWorktreeId,
        worktreePath: activeWorktreePath
      }
    })
  }

  const scopedFiles = activeWorktreeId
    ? openFiles.filter((file) => file.worktreeId === activeWorktreeId)
    : openFiles
  const candidateFiles = scopedFiles.length > 0 ? scopedFiles : openFiles

  for (const file of candidateFiles) {
    if (entries.length >= MAX_LOCAL_OPEN_FILE_ARTIFACTS + 1) {
      break
    }
    const kind = classifyOpenFileArtifactKind(file)
    if (!kind) {
      continue
    }
    const slug = `local-file:${file.id}`
    if (seenSlugs.has(slug)) {
      continue
    }
    seenSlugs.add(slug)
    const name = fileDisplayName(file)
    const pathLabel = file.relativePath || file.filePath || name
    entries.push({
      item: {
        id: `local:file:${file.id}`,
        slug,
        title:
          file.mode === 'diff' ? (file.relativePath ? `Diff: ${name}` : 'Combined diff') : name,
        kind,
        updatedAt: nowIso,
        fileName: pathLabel,
        previewText:
          file.mode === 'diff'
            ? `Open diff tab\n${pathLabel}`
            : `Local workspace file\n${pathLabel}`
      },
      action: {
        kind: 'open-file',
        fileId: file.id,
        worktreeId: file.worktreeId
      }
    })
  }

  return entries
}
