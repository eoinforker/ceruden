import type { HandlerGroup } from '../dispatch/handler-group-manifest'

export const QUEUE_HANDLER_GROUP: HandlerGroup = {
  name: 'queue',
  keys: ['queue', 'queue list', 'queue stop', 'queue limit'],
  load: async () => (await import('./queue.js')).QUEUE_HANDLERS
}
