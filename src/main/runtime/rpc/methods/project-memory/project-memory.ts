// A project's memory: decisions, notes and file claims, shared by every workspace of the project.
import {
  isRuntimePathAbsolute,
  relativePathInsideRoot
} from '../../../../../shared/file-access/cross-platform-path'
import {
  findMemory,
  memoryPath,
  PROJECT_MEMORY_LIMITS,
  type ProjectMemoryAuthor
} from '../../../../../shared/project-memory/project-memory'
import type {
  ProjectMemoryAdded,
  ProjectMemoryFound
} from '../../../../../shared/project-memory/project-memory-results'
import {
  ProjectMemoryAdd,
  ProjectMemoryEnd,
  ProjectMemoryExchange,
  ProjectMemoryFind,
  ProjectMemoryRemove
} from '../../../../../shared/rpc-contract/project-memory/project-memory-params'
import { getStructuredAgentSessionHost } from '../../../../native-chat/agent-session-wire/host/structured-agent-session-registry'
import { hasProject, projectMemoryPlace } from '../../../../project-memory/project-memory-place'
import { projectMemoryService } from '../../../../project-memory/project-memory-service'
import type { CerudenRuntimeService } from '../../../ceruden-runtime'
import { defineMethod, InvalidArgumentError } from '../../core'

type Workspace = { id: string; path: string; name: string; key: string; project: string }

async function workspaceOf(runtime: CerudenRuntimeService, selector: string): Promise<Workspace> {
  const row = await runtime.showManagedWorktree(selector, undefined, { matchFolders: true })
  const place = projectMemoryPlace(runtime.requireStore(), row.id)
  if (!place) {
    throw new InvalidArgumentError('This workspace has no project')
  }
  return { id: row.id, path: row.path, name: row.displayName, key: place.key, project: place.name }
}

function insideWorkspace(workspace: Workspace, file: string): string {
  const relative = isRuntimePathAbsolute(file) ? relativePathInsideRoot(workspace.path, file) : file
  const path = relative === null ? null : memoryPath(relative)
  if (path === null) {
    throw new InvalidArgumentError(`Not a file inside this workspace: ${file}`)
  }
  return path
}

function authorOf(
  workspace: Workspace,
  { by, chat }: { by: 'person' | 'agent'; chat?: string }
): ProjectMemoryAuthor {
  if (by === 'person') {
    return { kind: 'person', name: '' }
  }
  const named = chat
    ? getStructuredAgentSessionHost()?.deps.store.getRecord(chat)?.conversationName
    : undefined
  return {
    kind: 'agent',
    name: (named ?? '').slice(0, 200),
    workspace: workspace.name.slice(0, 200),
    ...(chat ? { chat } : {})
  }
}

export const PROJECT_MEMORY_METHODS = [
  defineMethod({
    name: 'projectMemory.find',
    permission: 'workspace',
    share: 'not-shared',
    params: ProjectMemoryFind,
    handler: async (params, { runtime }): Promise<ProjectMemoryFound> => {
      const workspace = await workspaceOf(runtime, params.worktree)
      const { store, exchange } = projectMemoryService()
      await exchange.refresh(runtime, workspace.key)
      const { worktree: _worktree, file, ...query } = params
      return {
        project: workspace.project,
        records: findMemory(
          await store.read(workspace.key),
          { ...query, ...(file ? { file: insideWorkspace(workspace, file) } : {}) },
          Date.now()
        ),
        shared: exchange.isShared(workspace.key)
      }
    }
  }),
  defineMethod({
    name: 'projectMemory.add',
    permission: 'workspace',
    share: 'not-shared',
    params: ProjectMemoryAdd,
    handler: async (params, { runtime }): Promise<ProjectMemoryAdded> => {
      const workspace = await workspaceOf(runtime, params.worktree)
      const { store, exchange } = projectMemoryService()
      await exchange.refresh(runtime, workspace.key)
      const files = (params.files ?? []).map((file) => insideWorkspace(workspace, file))
      if (params.kind === 'claim' ? files.length === 0 : params.text === '') {
        throw new InvalidArgumentError(
          params.kind === 'claim' ? 'Name at least one file' : 'Write what to remember'
        )
      }
      if (params.kind === 'decision' && !params.topic?.trim()) {
        throw new InvalidArgumentError('A decision needs a topic')
      }
      const added = await store.add(workspace.key, {
        kind: params.kind,
        topic: params.topic,
        text: params.text,
        files,
        replaces: params.replaces,
        minutes: params.minutes,
        by: authorOf(workspace, params)
      })
      if ('added' in added) {
        exchange.announce(runtime, workspace.key)
      }
      return added
    }
  }),
  defineMethod({
    name: 'projectMemory.end',
    permission: 'workspace',
    share: 'not-shared',
    params: ProjectMemoryEnd,
    handler: async (params, { runtime }) => {
      const workspace = await workspaceOf(runtime, params.worktree)
      const { store, exchange } = projectMemoryService()
      const ended = await store.end(workspace.key, {
        ...(params.id ? { id: params.id } : {}),
        by: authorOf(workspace, { by: 'agent', ...(params.chat ? { chat: params.chat } : {}) })
      })
      if (ended > 0) {
        exchange.announce(runtime, workspace.key)
      }
      return { ended }
    }
  }),
  defineMethod({
    name: 'projectMemory.remove',
    permission: 'workspace',
    share: 'not-shared',
    params: ProjectMemoryRemove,
    handler: async (params, { runtime }) => {
      const workspace = await workspaceOf(runtime, params.worktree)
      const { store, exchange } = projectMemoryService()
      const outcome = await store.remove(workspace.key, params.id, params.by)
      if (outcome === 'removed') {
        exchange.announce(runtime, workspace.key)
      }
      return { outcome }
    }
  }),
  defineMethod({
    // Another of the owner's computers with the same project; one without it learns only that.
    name: 'projectMemory.exchange',
    permission: 'workspace',
    share: 'not-shared',
    params: ProjectMemoryExchange,
    handler: async (params, { runtime }) => {
      if (!hasProject(runtime.requireStore(), params.project)) {
        return { known: false, records: [] }
      }
      const { store } = projectMemoryService()
      if (params.records.length > 0) {
        await store.merge(params.project, params.records)
      }
      const records = await store.read(params.project)
      return { known: true, records: records.slice(-PROJECT_MEMORY_LIMITS.records * 4) }
    }
  })
]
