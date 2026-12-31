import * as z from 'zod'
import { lazyZodSchema } from '../../schema/lazy-zod-schema'
import { requiredString } from '../rpc-param-primitives'

export const CommandQueueStop = lazyZodSchema(() =>
  z.object({ id: requiredString('Missing command id') })
)
