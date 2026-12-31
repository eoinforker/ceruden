// Work chats on this computer left behind, for the app and `ceru unfinished`.
import { UnfinishedDismiss } from '../../../../../shared/rpc-contract/unfinished-work/unfinished-work-params'
import type { UnfinishedWorkFound } from '../../../../../shared/unfinished-work/unfinished-work-results'
import { dismissUnfinished } from '../../../../unfinished-work/unfinished-work-dismissals'
import { listUnfinishedWork } from '../../../../unfinished-work/unfinished-work-list'
import { defineMethod } from '../../core'

export const UNFINISHED_WORK_METHODS = [
  defineMethod({
    name: 'unfinished.list',
    permission: 'workspace',
    share: 'not-shared',
    params: null,
    handler: (_params, { runtime }): Promise<UnfinishedWorkFound> => listUnfinishedWork(runtime)
  }),
  defineMethod({
    name: 'unfinished.dismiss',
    permission: 'workspace',
    share: 'not-shared',
    params: UnfinishedDismiss,
    handler: async ({ key, fingerprint }): Promise<{ dismissed: true }> => {
      await dismissUnfinished(key, fingerprint)
      return { dismissed: true }
    }
  })
]
