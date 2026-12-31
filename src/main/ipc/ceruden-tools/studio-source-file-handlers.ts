import { createHash } from 'node:crypto'
import { readFile, stat, writeFile } from 'node:fs/promises'
import { relative, sep } from 'node:path'
import { z } from 'zod'
import { lazyZodSchema } from '../../../shared/schema/lazy-zod-schema'
import type { FileWriteResult } from '../../../shared/file-write/file-write-disk-precondition'
import { replaceLocalFileBytesIfUnchanged } from '../../filesystem/local-file-io/local-disk-bytes-replace'
import type { IpcHandleRegistrar } from '../lazy-ipc-handle-group'
import {
  resolveContainedFile,
  resolveValidatedWorkspaceDir,
  type WorkspacePathAuthorizer
} from './ceruden-studio-fs-handlers'

const MAX_SOURCE_BYTES = 2 * 1024 * 1024

const sourceFileSchema = lazyZodSchema(() =>
  z.object({
    workspacePath: z.string(),
    filePath: z.string().regex(/\.(?:tsx|jsx|[cm]?[jt]s|css|json)$/i, 'Not a source file.')
  })
)
const sourceWriteSchema = lazyZodSchema(() =>
  sourceFileSchema.extend({
    filePath: z.string().regex(/\.(?:tsx|jsx|js|ts)$/i, 'Not a React source file.'),
    expected: z.string().max(MAX_SOURCE_BYTES),
    content: z.string().max(MAX_SOURCE_BYTES)
  })
)

/** Reads and replaces one source file for Studio, never outside the workspace or over newer edits. */
export function registerStudioSourceFileHandlers(
  ipc: IpcHandleRegistrar,
  authorizeWorkspacePath: WorkspacePathAuthorizer
): void {
  const locate = async (rawArgs: unknown): Promise<{ workspace: string; file: string }> => {
    const args = sourceFileSchema.parse(rawArgs)
    const workspace = await resolveValidatedWorkspaceDir(args.workspacePath, authorizeWorkspacePath)
    return { workspace, file: await resolveContainedFile(workspace, args.filePath, true) }
  }

  ipc.handle('ceruden-tools:studio:readSource', async (_event, rawArgs?: unknown) => {
    const { workspace, file } = await locate(rawArgs)
    if ((await stat(file)).size > MAX_SOURCE_BYTES) {
      throw new Error('Source file is larger than 2 MiB.')
    }
    return {
      relativePath: relative(workspace, file).split(sep).join('/'),
      content: await readFile(file, 'utf8')
    }
  })

  ipc.handle(
    'ceruden-tools:studio:writeSource',
    async (_event, rawArgs?: unknown): Promise<FileWriteResult> => {
      const { expected, content } = sourceWriteSchema.parse(rawArgs)
      const { file } = await locate(rawArgs)
      return replaceLocalFileBytesIfUnchanged(
        file,
        async (temp, options) => {
          // The folder may have become a link out of the workspace since it was checked.
          if ((await locate(rawArgs)).file !== file) {
            throw new Error('The source file moved while it was being saved.')
          }
          await writeFile(temp, content, { encoding: 'utf8', flag: 'wx', ...options })
        },
        { expectedSha256: createHash('sha256').update(expected, 'utf8').digest('hex') }
      )
    }
  )
}
