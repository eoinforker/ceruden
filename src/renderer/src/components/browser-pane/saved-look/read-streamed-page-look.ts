import { callRuntimeRpc } from '@/runtime/rpc/calls/runtime-rpc-call'
import { toRuntimeWorktreeSelector } from '@/runtime/rpc/targets/runtime-worktree-selector'
import { READ_PAGE_LOOK_SCRIPT } from '../../../../../shared/browser/saved-look/read-page-look-script'
import { readRemoteBrowserEvalJson } from '../stream-remote/remote-browser-page-input-model'

/** A page the server runs is measured there, by the same script. */
export async function readStreamedPageLook(
  environmentId: string,
  worktreeId: string,
  remotePageId: string
): Promise<unknown> {
  const result = await callRuntimeRpc(
    { kind: 'environment', environmentId },
    'browser.eval',
    {
      worktree: toRuntimeWorktreeSelector(worktreeId),
      page: remotePageId,
      expression: READ_PAGE_LOOK_SCRIPT
    },
    { timeoutMs: 20_000, suppressFeatureInteraction: true }
  )
  return readRemoteBrowserEvalJson(result)
}
