import type { AgentSessionRecord } from '../../shared/agent-session/lifecycle/agent-session-record'
import { ProjectMemoryExchange } from './project-memory-exchange'
import { projectMemoryInstructions } from './project-memory-instructions'
import { projectMemoryPlace, type ProjectMemoryCatalog } from './project-memory-place'
import { ProjectMemoryStore } from './project-memory-store'

class ProjectMemoryService {
  readonly store = new ProjectMemoryStore()
  readonly exchange = new ProjectMemoryExchange(this.store)
}

let service: ProjectMemoryService | null = null

export function projectMemoryService(): ProjectMemoryService {
  service ??= new ProjectMemoryService()
  return service
}

/** A chat still starts when its project's memory can't be read. */
export async function withProjectMemoryInstructions(
  own: string | null,
  record: Pick<AgentSessionRecord, 'location'>,
  catalog: ProjectMemoryCatalog
): Promise<string | null> {
  try {
    const place = projectMemoryPlace(catalog, record.location.workspaceId)
    const memory = place
      ? projectMemoryInstructions(await projectMemoryService().store.read(place.key), Date.now())
      : null
    return [own, memory].filter(Boolean).join('\n\n') || null
  } catch (error) {
    console.warn('[project-memory] could not be read for a new chat', error)
    return own
  }
}
