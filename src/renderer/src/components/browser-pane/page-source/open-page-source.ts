import { toast } from 'sonner'
import { openDetectedFilePath } from '@/components/terminal-pane/links/files/terminal-file-open-routing'
import { getTerminalFileContext } from '@/components/terminal-pane/host-files/terminal-file-path-mapping'
import { translate } from '@/i18n/i18n'
import { joinWorktreePath } from '@/lib/editor/navigation/import-candidate-paths'
import { relativePathInsideRoot } from '../../../../../shared/file-access/cross-platform-path'
import { listRuntimeFiles } from '@/runtime/files/search/runtime-file-search-client'
import { runtimeTargetEnvironmentId } from '@/runtime/rpc/targets/runtime-client-target'
import { useAppStore } from '@/store'
import {
  matchPageSourceFiles,
  parsePageSource
} from '../../../../../shared/browser/element-grab/page-source-file'

/** Opens the file a page element came from, at its line. */
export async function openPageSource(worktreeId: string, source: string): Promise<void> {
  const place = parsePageSource(source)
  const root = useAppStore.getState().getKnownWorktreeById(worktreeId)?.path
  if (!place || !root) {
    return
  }
  const context = getTerminalFileContext(worktreeId, root)
  let filePath =
    place.absolute && relativePathInsideRoot(root, place.path) !== null ? place.path : null
  if (!filePath) {
    const files = await listRuntimeFiles(context, {
      rootPath: root,
      nameFilter: place.path.split('/').at(-1)
    }).catch(() => [])
    const matches = matchPageSourceFiles(files, place)
    if (matches.length > 1) {
      toast.info(
        translate(
          'browser.pageSource.ambiguous',
          'This workspace has {{total}} files called {{file}}, and the page does not say which one it uses.',
          { total: matches.length, file: place.path }
        )
      )
      return
    }
    filePath = matches[0] ? joinWorktreePath(root, matches[0]) : place.absolute ? place.path : null
  }
  if (!filePath) {
    toast.info(
      translate('browser.pageSource.missing', "Couldn't find {{file}} in this workspace.", {
        file: place.path
      })
    )
    return
  }
  openDetectedFilePath(filePath, place.line, place.column, {
    worktreeId,
    worktreePath: root,
    runtimeEnvironmentId: runtimeTargetEnvironmentId(context.target),
    explicitDestination: 'editor'
  })
}
