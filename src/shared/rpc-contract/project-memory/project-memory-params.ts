import * as z from 'zod'
import {
  PROJECT_MEMORY_KINDS,
  PROJECT_MEMORY_LIMITS as LIMITS
} from '../../project-memory/project-memory'
import { lazyZodSchema } from '../../schema/lazy-zod-schema'
import { requiredString } from '../rpc-param-primitives'

const Kind = lazyZodSchema(() => z.enum(PROJECT_MEMORY_KINDS))
const Path = lazyZodSchema(() => z.string().trim().min(1).max(4_096))
const RecordId = lazyZodSchema(() => z.string().regex(/^[0-9a-f]{8,32}$/))
const Time = lazyZodSchema(() => z.number().int().nonnegative().max(8.64e15))
const Workspace = lazyZodSchema(() =>
  z.object({ worktree: requiredString('Missing worktree selector') })
)

export const ProjectMemoryFind = lazyZodSchema(() =>
  Workspace.extend({
    kind: Kind.optional(),
    topic: z.string().max(512).optional(),
    file: Path.optional(),
    words: z.string().max(2_000).optional(),
    history: z.boolean().optional()
  })
)

export const ProjectMemoryAdd = lazyZodSchema(() =>
  Workspace.extend({
    kind: Kind,
    topic: z.string().max(512).optional(),
    text: z.string().trim().max(LIMITS.text, `Keep it under ${LIMITS.text} characters`),
    files: z.array(Path).max(LIMITS.files).optional(),
    replaces: RecordId.optional(),
    minutes: z.number().int().positive().max(LIMITS.claimMinutes).optional(),
    by: z.enum(['person', 'agent']),
    chat: z.string().max(512).optional()
  })
)

export const ProjectMemoryEnd = lazyZodSchema(() =>
  Workspace.extend({ id: RecordId.optional(), chat: z.string().max(512).optional() })
)

export const ProjectMemoryRemove = lazyZodSchema(() =>
  Workspace.extend({ id: RecordId, by: z.enum(['person', 'agent']) })
)

export const ProjectMemoryRecordSchema = lazyZodSchema(() =>
  z.object({
    id: RecordId,
    kind: Kind,
    topic: z.string().max(LIMITS.topic).optional(),
    text: z.string().max(LIMITS.text),
    files: z.array(z.string().max(LIMITS.path)).max(LIMITS.files),
    by: z.object({
      kind: z.enum(['person', 'agent']),
      name: z.string().max(200),
      chat: z.string().max(512).optional(),
      workspace: z.string().max(200).optional()
    }),
    at: Time,
    endsAt: Time.optional(),
    endedAt: Time.optional(),
    removedAt: Time.optional(),
    elsewhere: z.literal(true).optional()
  })
)

export const ProjectMemoryExchange = lazyZodSchema(() =>
  z.object({
    project: z.string().min(1).max(1_024),
    records: z.array(z.unknown()).max(LIMITS.records * 4)
  })
)
