import { getTerminalFileContext } from '@/components/terminal-pane/host-files/terminal-file-path-mapping'
import { joinWorktreePath } from '@/lib/editor/navigation/import-candidate-paths'
import { writeRuntimeFile } from '@/runtime/files/mutations/runtime-file-mutation-client'
import { readWorktreeFileContent } from '@/runtime/files/reads/runtime-file-read-client'
import {
  listRuntimeFiles,
  searchRuntimeFiles
} from '@/runtime/files/search/runtime-file-search-client'
import { useAppStore } from '@/store'
import { relativePathInsideRoot } from '../../../../../shared/file-access/cross-platform-path'
import { getCerudenStudioApi } from '../ceruden-bridge-api'
import { getDiskBaselineSignature } from '../../../../../shared/file-write/disk-baseline-signature'

/** One workspace's source files, on whichever machine that workspace lives. */
export type SourceAccess = {
  list: (fileName: string) => Promise<string[]>
  /** Files whose text matches, installed packages and build output left out. */
  search: (pattern: string, include: string) => Promise<string[]>
  /** `path` may be absolute; the answer is always relative to the workspace. */
  read: (path: string) => Promise<{ relativePath: string; content: string }>
  /** False when the file changed since `expected` was read; nothing is written then. */
  write: (relativePath: string, expected: string, content: string) => Promise<boolean>
  hasUnsavedEdits: (relativePath: string) => boolean
}

const NOT_WRITTEN_HERE = 'node_modules/**,dist/**,build/**,out/**,.next/**,coverage/**'

/** Null when the workspace is on a machine whose files cannot be reached from here. */
export function openSourceAccess(worktreeId: string): SourceAccess | null {
  const root = useAppStore.getState().getKnownWorktreeById(worktreeId)?.path
  if (!root) {
    return null
  }
  const context = getTerminalFileContext(worktreeId, root)
  if (!context.sourceHostResolved || (context.target.kind === 'local' && context.connectionId)) {
    return null
  }
  const { readSource, writeSource } = getCerudenStudioApi() ?? {}
  if (!readSource || !writeSource) {
    return null
  }
  const isLocal = context.target.kind === 'local'
  const insideRoot = (path: string): string => {
    const relative = relativePathInsideRoot(root, joinWorktreePath(root, path))
    if (!relative || relative.split(/[\\/]/).includes('..')) {
      throw new Error('Outside the workspace')
    }
    return relative
  }

  return {
    list: async (fileName) => {
      const files = await listRuntimeFiles(context, { rootPath: root, nameFilter: fileName })
      return files.filter((file) => !/(?:^|[\\/])node_modules[\\/]/.test(file))
    },
    search: async (pattern, include) => {
      const result = await searchRuntimeFiles(context, {
        query: pattern,
        rootPath: root,
        useRegex: true,
        caseSensitive: true,
        includePattern: include,
        excludePattern: NOT_WRITTEN_HERE,
        maxResults: 2000,
        searchLane: 'navigation'
      })
      return result.files.map((file) => file.relativePath.replaceAll('\\', '/'))
    },
    read: async (path) => {
      if (isLocal) {
        return readSource({ workspacePath: root, filePath: path })
      }
      const relativePath = insideRoot(relativePathInsideRoot(root, path) ?? path)
      const file = await readWorktreeFileContent(context, joinWorktreePath(root, relativePath))
      if (file.isBinary) {
        throw new Error('Not text')
      }
      return { relativePath, content: file.content }
    },
    write: async (relativePath, expected, content) => {
      const result = isLocal
        ? await writeSource({ workspacePath: root, filePath: relativePath, expected, content })
        : await writeRuntimeFile(
            context,
            joinWorktreePath(root, insideRoot(relativePath)),
            content,
            undefined,
            { expectedSignature: getDiskBaselineSignature(expected), requireLosslessUtf8: true }
          )
      return result.ok
    },
    hasUnsavedEdits: (relativePath) =>
      useAppStore
        .getState()
        .openFiles.some(
          (file) =>
            file.isDirty &&
            file.worktreeId === worktreeId &&
            relativePathInsideRoot(root, file.filePath)?.replaceAll('\\', '/') === relativePath
        )
  }
}
