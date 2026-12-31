import { toast } from 'sonner'
import { getTerminalFileContext } from '@/components/terminal-pane/host-files/terminal-file-path-mapping'
import { useTranslate } from '@/i18n/use-translate'
import { useActiveWorktree } from '@/store/workspaces/selection/use-selected-worktree'
import { buildDesignMarkup } from '../../../../../shared/studio/design/design-markup'
import type { DesignRecipe } from '../../../../../shared/studio/design/design-recipe'
import { getCerudenCanvasApi } from '../ceruden-bridge-api'
import { measureDesignLine } from './design-assets'

function safeProjectName(headline: string): string {
  const normalized = headline.trim().replace(/\s+/g, ' ')
  return /[a-z0-9]/i.test(normalized) ? normalized : 'design'
}

/** Writes the design into the open local workspace as a small Vite project; absent where it cannot. */
export function useDesignProject(): ((recipe: DesignRecipe) => Promise<void>) | undefined {
  const t = useTranslate()
  const worktree = useActiveWorktree()
  const write = getCerudenCanvasApi()?.promoteToVite
  if (!write || !worktree) {
    return undefined
  }
  const context = getTerminalFileContext(worktree.id, worktree.path)
  if (!context.sourceHostResolved || context.target.kind !== 'local' || context.connectionId) {
    return undefined
  }
  return async (recipe) => {
    const { html, css } = buildDesignMarkup(recipe, measureDesignLine)
    const { projectDir } = await write({
      targetDir: worktree.path,
      projectName: safeProjectName(recipe.headline),
      html,
      css
    })
    toast.success(t('perient.design.projectMade', 'Project made'), { description: projectDir })
  }
}
