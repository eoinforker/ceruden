// Heavy commands that agents and terminals on this computer run in turn, through `ceru queue`.
import type { CommandQueueView } from '../../../../../shared/command-queue/command-queue'
import { CommandQueueFiles } from '../../../../../shared/command-queue/command-queue-files'
import { CommandQueueStop } from '../../../../../shared/rpc-contract/command-queue/command-queue-params'
import { defineMethod } from '../../core'

export const COMMAND_QUEUE_METHODS = [
  defineMethod({
    name: 'commandQueue.list',
    permission: 'workspace',
    share: 'not-shared',
    params: null,
    handler: (): Promise<CommandQueueView> => new CommandQueueFiles().view()
  }),
  defineMethod({
    name: 'commandQueue.stop',
    permission: 'workspace',
    share: 'not-shared',
    params: CommandQueueStop,
    handler: async ({ id }): Promise<{ stopped: boolean }> => ({
      stopped: await new CommandQueueFiles().stop(id)
    })
  })
]
