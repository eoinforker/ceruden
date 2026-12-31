import { useEffect, useState } from 'react'
import { LOCAL_EXECUTION_HOST_ID } from '../../../../shared/execution-host/execution-host'
import { groupFoundProjects, type FoundProject } from './found-projects'

const RECENT_CHATS = 150
// Past this a slow scan would move the rows under someone already choosing.
const WAIT_MS = 4_000

async function findProjects(): Promise<FoundProject[]> {
  const { sessions } = await window.api.aiVault.listSessions({
    limit: RECENT_CHATS,
    executionHostScope: LOCAL_EXECUTION_HOST_ID,
    background: true
  })
  const folders = [...new Set(sessions.flatMap(({ cwd }) => (cwd ? [cwd] : [])))]
  return groupFoundProjects(sessions, await window.api.onboarding.findProjectRoots(folders))
}

/** Projects that agents on this computer already worked in; null while still looking. */
export function useFoundProjects(): readonly FoundProject[] | null {
  const [found, setFound] = useState<readonly FoundProject[] | null>(null)
  useEffect(() => {
    let settled = false
    const settle = (projects: readonly FoundProject[]): void => {
      if (!settled) {
        settled = true
        setFound(projects)
      }
    }
    const timer = setTimeout(() => settle([]), WAIT_MS)
    findProjects().then(settle, () => settle([]))
    return () => {
      settled = true
      clearTimeout(timer)
    }
  }, [])
  return found
}
