import { toast } from 'sonner'
import { translate } from '@/i18n/i18n'
import { workspaceFileRoot } from '@/lib/files/search/workspace-file-root'
import { joinPath } from '@/lib/path'
import { readIpcErrorDetail } from '@/runtime/errors/ipc-error'
import { runtimePathExists } from '@/runtime/files/metadata/runtime-file-metadata-client'
import {
  createRuntimePath,
  writeRuntimeFile
} from '@/runtime/files/mutations/runtime-file-mutation-client'
import { readRuntimeFileContent } from '@/runtime/files/reads/runtime-file-read-client'
import type { RuntimeFileOperationArgs } from '@/runtime/files/runtime-file-client-types'
import { useAppStore } from '@/store/index'
import { selectFileListWorktree } from '@/store/workspaces/selection/known-worktree-selection'
import {
  addLookVersion,
  formatLookFile,
  parseLookFile
} from '../../../../../shared/browser/saved-look/look-file'
import { lookFromPage } from '../../../../../shared/browser/saved-look/look-from-page'
import { LOOKS_FOLDER, lookSource } from '../../../../../shared/browser/saved-look/look-path'
import {
  parsePageMeasurements,
  type LookTokens
} from '../../../../../shared/browser/saved-look/page-measurements'
import { getDiskBaselineSignature } from '../../../../../shared/file-write/disk-baseline-signature'
import { getTabEntryFileOperationContext } from '@/components/tab-bar/create-entry/tab-create-entry-local-path'

const MISSING_FILE = { expectedSignature: getDiskBaselineSignature('') }
const saving = new Set<string>()

/** Reads the open page once, writes its look into the workspace, and opens the board on it. */
export async function savePageLook({
  browserPageId,
  worktreeId,
  pageUrl,
  readPage
}: {
  browserPageId: string
  worktreeId: string
  pageUrl: string
  readPage: () => Promise<unknown>
}): Promise<void> {
  if (saving.has(browserPageId)) {
    return
  }
  saving.add(browserPageId)
  const progress = toast.loading(translate('browser.savedLook.reading', 'Reading the page…'))
  try {
    const page = parsePageMeasurements(await readPage())
    const source = lookSource(pageUrl)
    if (!page || !source) {
      throw new Error(
        translate('browser.savedLook.unreadablePage', 'This page could not be measured.')
      )
    }
    if (page.type.length === 0 && page.buttons.length === 0) {
      throw new Error(
        translate('browser.savedLook.emptyPage', 'There is nothing on this page to read yet.')
      )
    }
    const state = useAppStore.getState()
    const root = workspaceFileRoot(selectFileListWorktree(state, worktreeId))
    if (!root) {
      throw new Error(
        translate(
          'browser.savedLook.noWorkspace',
          'Open a workspace first, so there is a place to save it.'
        )
      )
    }
    const context = getTabEntryFileOperationContext(state, worktreeId, root)
    const relativePath = await writeLook(context, root, source, lookFromPage(page))
    useAppStore.getState().openFile(
      {
        filePath: joinPath(root, relativePath),
        relativePath,
        worktreeId,
        language: 'json',
        mode: 'edit'
      },
      { preview: false }
    )
    toast.success(translate('browser.savedLook.saved', 'Look saved'), {
      id: progress,
      description: relativePath
    })
  } catch (error) {
    toast.error(translate('browser.savedLook.failed', "Couldn't save this look"), {
      id: progress,
      description: readIpcErrorDetail(error) ?? String(error)
    })
  } finally {
    saving.delete(browserPageId)
  }
}

/** The same address keeps one file, so saving it again adds a version instead of a copy. */
async function writeLook(
  context: RuntimeFileOperationArgs,
  root: string,
  source: NonNullable<ReturnType<typeof lookSource>>,
  tokens: LookTokens
): Promise<string> {
  const now = new Date()
  const version = { ...tokens, by: 'page' as const }
  const first = { ...version, id: 'v1', savedAt: now.toISOString() }
  const fresh = formatLookFile({
    format: 'ceruden-look',
    name: source.name,
    from: source.from,
    versions: [first]
  })
  await makeLooksFolder(context, root)
  for (let attempt = 1; attempt <= 50; attempt += 1) {
    const relativePath =
      attempt === 1 ? source.path : source.path.replace('.look.json', `-${attempt}.look.json`)
    const filePath = joinPath(root, relativePath)
    let content = fresh
    let precondition = MISSING_FILE
    if (await runtimePathExists(context, filePath)) {
      const saved = await readRuntimeFileContent({
        target: context.target,
        worktreeId: context.worktreeId ?? undefined,
        filePath,
        relativePath
      })
      const parsed = parseLookFile(saved.content)
      // An empty file is one an earlier save made and could not fill.
      if (!parsed.ok && saved.content.trim()) {
        continue
      }
      if (parsed.ok) {
        content = formatLookFile(addLookVersion(parsed.look, version, now))
      }
      precondition = { expectedSignature: getDiskBaselineSignature(saved.content) }
    } else {
      await createRuntimePath(context, filePath, 'file')
    }
    const written = await writeRuntimeFile(context, filePath, content, undefined, precondition)
    if (written.ok) {
      return relativePath
    }
  }
  throw new Error(translate('browser.savedLook.busyFile', 'The file kept changing. Try again.'))
}

async function makeLooksFolder(context: RuntimeFileOperationArgs, root: string): Promise<void> {
  let folder = root
  let madeParent = false
  for (const part of LOOKS_FOLDER.split('/')) {
    folder = joinPath(folder, part)
    if (!(await runtimePathExists(context, folder))) {
      if (madeParent) {
        // The Linux file watcher misses a folder made in the same moment as its parent.
        await new Promise((resolve) => setTimeout(resolve, 400))
      }
      await createRuntimePath(context, folder, 'directory')
      madeParent = true
    }
  }
}
