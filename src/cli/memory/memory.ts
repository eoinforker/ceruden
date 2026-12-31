// `ceru memory`: what this project's agents decided, noted, and are editing.
import { isAbsolute, resolve } from 'node:path'
import {
  PROJECT_MEMORY_KINDS,
  type ProjectMemoryRecord
} from '../../shared/project-memory/project-memory'
import type {
  ProjectMemoryAdded,
  ProjectMemoryFound
} from '../../shared/project-memory/project-memory-results'
import { readInjectedAgentSessionId } from '../../shared/agent-session/lifecycle/launch/agent-session-caller-env'
import {
  getOptionalPositiveIntegerFlag,
  getOptionalStringFlag,
  getPresentNonBlankRepeatedStringFlag,
  getRequiredStringFlag
} from '../arguments/flags'
import type { CommandHandler, HandlerContext } from '../dispatch/dispatch'
import { printResult } from '../output/command-result-output'
import { RuntimeClientError } from '../runtime/connection/types'
import {
  getOptionalWorktreeSelector,
  resolveCurrentWorktreeSelector
} from '../workspace-selection/workspace-selector'

async function workspaceSelector({ flags, cwd, client }: HandlerContext): Promise<string> {
  const named = await getOptionalWorktreeSelector(flags, 'worktree', cwd, client)
  if (named) {
    return named
  }
  if (client.isRemote) {
    throw new RuntimeClientError('invalid_argument', 'Pass --worktree for a paired server.')
  }
  return resolveCurrentWorktreeSelector(cwd, client)
}

function callerChat({ client }: HandlerContext): { chat?: string } {
  const chat = readInjectedAgentSessionId() ?? process.env.CERUDEN_TERMINAL_HANDLE?.trim()
  return chat && !client.isRemote ? { chat } : {}
}

/** Paths are read from the folder the command runs in; a paired server's from its project. */
function filePaths({ flags, cwd, client }: HandlerContext): string[] {
  return getPresentNonBlankRepeatedStringFlag(flags, 'file').map((file) =>
    client.isRemote || isAbsolute(file) ? file : resolve(cwd, file)
  )
}

const minutesLeft = (at: number): string => {
  const minutes = Math.max(1, Math.round((at - Date.now()) / 60_000))
  return minutes < 90 ? `${minutes} min` : `${Math.round(minutes / 60)} h`
}

function writer({ by, elsewhere }: ProjectMemoryRecord): string {
  const name = by.kind === 'person' ? 'the user' : by.name || 'an agent'
  return [name, by.workspace && `in ${by.workspace}`, elsewhere && 'on another computer']
    .filter(Boolean)
    .join(' ')
}

function formatRecord(record: ProjectMemoryRecord): string {
  const on = new Date(record.at).toISOString().slice(0, 10)
  const live = record.kind === 'claim' && !record.endedAt && (record.endsAt ?? 0) > Date.now()
  const head = [
    record.id,
    record.kind === 'claim' ? 'editing' : record.kind,
    ...(record.topic ? [record.topic] : []),
    `by ${writer(record)}`,
    record.kind === 'claim'
      ? live
        ? `for ${minutesLeft(record.endsAt ?? 0)} more`
        : 'finished'
      : on
  ].join('  ')
  return [
    head,
    ...(record.text ? record.text.split('\n').map((line) => `  ${line}`) : []),
    ...(record.files.length > 0 ? [`  files: ${record.files.join(', ')}`] : [])
  ].join('\n')
}

function refusal(added: Extract<ProjectMemoryAdded, { refused: string }>): string {
  const standing = added.standing ? `\n${formatRecord(added.standing)}` : ''
  switch (added.refused) {
    case 'claimed':
      return `Someone is already editing there. Do other work first, or ask them.${standing}`
    case 'decided':
      return `This topic is already decided. Keep to it, or pass --replaces ${added.standing?.id} to change it.${standing}`
    case 'gone':
      return 'The decision you are replacing no longer stands. Run ceru memory list, then save again without --replaces.'
    case 'full':
      return 'This project has as much saved as it can hold. Remove what is out of date first.'
  }
}

async function add(context: HandlerContext, draft: Record<string, unknown>): Promise<void> {
  const response = await context.client.call<ProjectMemoryAdded>('projectMemory.add', {
    worktree: await workspaceSelector(context),
    files: filePaths(context),
    by: 'agent',
    ...callerChat(context),
    ...draft
  })
  if ('refused' in response.result) {
    process.exitCode = 1
  }
  printResult(response, context.json, (result) =>
    'added' in result ? `Saved\n${formatRecord(result.added)}` : refusal(result)
  )
}

function kindFlag(flags: HandlerContext['flags']): { kind?: string } {
  const raw = getOptionalStringFlag(flags, 'kind')
  const kind = raw === 'editing' ? 'claim' : raw
  if (kind !== undefined && !PROJECT_MEMORY_KINDS.some((known) => known === kind)) {
    throw new RuntimeClientError('invalid_argument', 'Use --kind decision, note or claim.')
  }
  return kind ? { kind } : {}
}

export const MEMORY_HANDLERS: Record<string, CommandHandler> = {
  'memory list': async (context) => {
    const { flags, client, json } = context
    const files = filePaths(context)
    if (files.length > 1) {
      throw new RuntimeClientError('invalid_argument', 'Pass one --file.')
    }
    const topic = getOptionalStringFlag(flags, 'topic')
    const words = getOptionalStringFlag(flags, 'query')
    const response = await client.call<ProjectMemoryFound>('projectMemory.find', {
      worktree: await workspaceSelector(context),
      ...kindFlag(flags),
      ...(topic ? { topic } : {}),
      ...(words ? { words } : {}),
      ...(files[0] ? { file: files[0] } : {}),
      ...(flags.get('history') === true ? { history: true } : {})
    })
    printResult(response, json, ({ project, records }) =>
      records.length > 0
        ? records.map(formatRecord).join('\n\n')
        : `Nothing saved for ${project} matches.`
    )
  },
  'memory decide': async (context) => {
    const replaces = getOptionalStringFlag(context.flags, 'replaces')
    await add(context, {
      kind: 'decision',
      topic: getRequiredStringFlag(context.flags, 'topic'),
      text: getRequiredStringFlag(context.flags, 'text'),
      ...(replaces ? { replaces } : {})
    })
  },
  'memory note': async (context) => {
    const topic = getOptionalStringFlag(context.flags, 'topic')
    await add(context, {
      kind: 'note',
      text: getRequiredStringFlag(context.flags, 'text'),
      ...(topic ? { topic } : {})
    })
  },
  'memory claim': async (context) => {
    const minutes = getOptionalPositiveIntegerFlag(context.flags, 'minutes')
    await add(context, {
      kind: 'claim',
      text: getOptionalStringFlag(context.flags, 'text') ?? '',
      ...(minutes ? { minutes } : {})
    })
  },
  'memory done': async (context) => {
    const id = getOptionalStringFlag(context.flags, 'id')
    const response = await context.client.call<{ ended: number }>('projectMemory.end', {
      worktree: await workspaceSelector(context),
      ...(id ? { id } : {}),
      ...callerChat(context)
    })
    printResult(response, context.json, ({ ended }) =>
      ended === 0
        ? 'No files were held.'
        : `Let go of ${ended === 1 ? 'one claim' : `${ended} claims`}.`
    )
  },
  'memory remove': async (context) => {
    const response = await context.client.call<{ outcome: 'removed' | 'missing' | 'theirs' }>(
      'projectMemory.remove',
      {
        worktree: await workspaceSelector(context),
        id: getRequiredStringFlag(context.flags, 'id'),
        by: 'agent'
      }
    )
    if (response.result.outcome !== 'removed') {
      process.exitCode = 1
    }
    printResult(
      response,
      context.json,
      ({ outcome }) =>
        ({
          removed: 'Removed.',
          missing: 'Nothing has that id.',
          theirs: 'The user wrote that one, so only they can remove it, in Ceruden.'
        })[outcome]
    )
  }
}
