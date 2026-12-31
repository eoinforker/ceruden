import type { ProjectMemoryRecord } from './project-memory'

export type ProjectMemoryAdded =
  | { added: ProjectMemoryRecord }
  | {
      /** `decided`: the topic stands otherwise than the caller thought. `gone`: what it replaces no
       *  longer stands. `claimed`: someone else is on one of the files. */
      refused: 'decided' | 'gone' | 'claimed' | 'full'
      standing?: ProjectMemoryRecord
    }

export type ProjectMemoryFound = {
  project: string
  records: ProjectMemoryRecord[]
  /** Whether paired computers with the same project share it. */
  shared: boolean
}
