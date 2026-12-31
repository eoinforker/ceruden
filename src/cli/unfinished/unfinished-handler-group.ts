import type { HandlerGroup } from '../dispatch/handler-group-manifest'

export const UNFINISHED_HANDLER_GROUP: HandlerGroup = {
  name: 'unfinished',
  keys: ['unfinished'],
  load: async () => (await import('./unfinished.js')).UNFINISHED_HANDLERS
}
