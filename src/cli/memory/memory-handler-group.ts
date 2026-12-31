import type { HandlerGroup } from '../dispatch/handler-group-manifest'

export const MEMORY_HANDLER_GROUP: HandlerGroup = {
  name: 'memory',
  keys: [
    'memory list',
    'memory decide',
    'memory note',
    'memory claim',
    'memory done',
    'memory remove'
  ],
  load: async () => (await import('./memory.js')).MEMORY_HANDLERS
}
