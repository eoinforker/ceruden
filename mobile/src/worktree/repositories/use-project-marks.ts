import { useQueries, type QueryObserverResult } from '@tanstack/react-query'
import { useCallback, useMemo } from 'react'
import {
  getRepoExecutionHostId,
  LOCAL_EXECUTION_HOST_ID,
  normalizeExecutionHostId,
  type ExecutionHostId
} from '../../../../src/shared/execution-host/execution-host'
import {
  repoMarkKey,
  resolveRepoMarkAppearances
} from '../../../../src/shared/repository/appearance/repo-mark-appearance'
import { DEFAULT_REPO_BADGE_COLOR } from '../../../../src/shared/repository/appearance/repo-badge-color'
import { suggestRepoMonogram } from '../../../../src/shared/repository/appearance/repo-monogram'
import {
  hostRepoCatalogQuery,
  NO_HOST_LIST_INPUT,
  relayedHostRepoCatalogQuery,
  type HostRepoCatalog
} from '../../host-screen/catalog/host-list-queries'
import type {
  HostRepoCatalogRow,
  MobileRenderableRepoIcon
} from '../../host-screen/host-screen-reply-schema'
import { hostObserverOptions } from '../../query/host-query'
import type { RpcClient } from '../../transport/rpc/rpc-client-contract'
import { scopeRpcClientToExecutionHost } from '../../worktree/execution-hosts/execution-host-scoped-rpc-client'

export type ProjectMark = Readonly<{
  name: string
  color: string
  icon: MobileRenderableRepoIcon
}>

const placeKey = (hostId: string, exec: string): string => `${hostId}\n${exec}`

/** A host's projects by repo id, marked as its desktop marks them. */
function catalogProjects(catalog: readonly HostRepoCatalogRow[]): ReadonlyMap<string, ProjectMark> {
  const marks = resolveRepoMarkAppearances(
    catalog.map((repo) => ({
      id: repo.id,
      displayName: repo.displayName,
      badgeColor: repo.badgeColor ?? DEFAULT_REPO_BADGE_COLOR,
      addedAt: typeof repo.addedAt === 'number' ? repo.addedAt : 0,
      connectionId: repo.connectionId,
      executionHostId: getRepoExecutionHostId(repo),
      repoIcon:
        repo.repoIcon?.type === 'image'
          ? { type: 'image', src: repo.repoIcon.src, source: 'upload', label: repo.repoIcon.label }
          : repo.repoIcon
    }))
  )
  const projects = new Map<string, ProjectMark>()
  for (const repo of catalog) {
    const key = repoMarkKey({ id: repo.id, executionHostId: getRepoExecutionHostId(repo) })
    const mark = marks.get(key)
    if (mark) {
      projects.set(key, { name: repo.displayName, color: mark.color, icon: mark.icon })
    }
  }
  return projects
}

export type ProjectPlace = Readonly<{ hostId: string; exec: ExecutionHostId }>

/** Projects as their computers mark them. Reads only `places`, and only while `subscribed`. */
export function useProjectMarks(
  places: readonly ProjectPlace[],
  clients: readonly { hostId: string; client: RpcClient }[],
  subscribed: boolean
): (
  project: ProjectPlace & { repoId: string; owner?: ExecutionHostId; name: string }
) => ProjectMark {
  // A string, so the reads keep their identity while the list's rows change.
  const placeKeys = [...new Set(places.map((place) => placeKey(place.hostId, place.exec)))]
    .sort()
    .join('\0')
  const placeList = useMemo(() => (placeKeys ? placeKeys.split('\0') : []), [placeKeys])
  const queries = useMemo(() => {
    const byHost = new Map(clients.map((entry) => [entry.hostId, entry.client]))
    return placeList.map((place) => {
      const [hostId = '', execId] = place.split('\n')
      const exec = normalizeExecutionHostId(execId) ?? LOCAL_EXECUTION_HOST_ID
      const client = byHost.get(hostId) ?? null
      const options = hostObserverOptions(
        exec === LOCAL_EXECUTION_HOST_ID ? hostRepoCatalogQuery : relayedHostRepoCatalogQuery,
        client && exec !== LOCAL_EXECUTION_HOST_ID
          ? scopeRpcClientToExecutionHost(client, exec)
          : client,
        hostId,
        { exec },
        NO_HOST_LIST_INPUT
      )
      return exec === LOCAL_EXECUTION_HOST_ID ? options : { ...options, refetchInterval: 60_000 }
    })
  }, [placeList, clients])
  const combine = useCallback(
    (results: QueryObserverResult<HostRepoCatalog>[]) => results.map((result) => result.data),
    []
  )
  const catalogs = useQueries({ queries, combine, subscribed })
  const projectsByPlace = useMemo(
    () =>
      new Map(
        placeList.map((place, at) => [place, catalogProjects(catalogs[at]?.catalog ?? [])] as const)
      ),
    [placeList, catalogs]
  )
  return useCallback(
    ({ hostId, exec, owner = exec, repoId, name }) => {
      const projects = projectsByPlace.get(placeKey(hostId, exec))
      // A scoped relay can describe its own projects as local.
      const known =
        projects?.get(repoMarkKey({ id: repoId, executionHostId: owner })) ??
        projects?.get(repoMarkKey({ id: repoId, executionHostId: LOCAL_EXECUTION_HOST_ID }))
      // Until the list arrives, or for a folder it doesn't name, the row's own project name.
      return (
        known ?? {
          name,
          color: DEFAULT_REPO_BADGE_COLOR,
          icon: { type: 'letters', text: suggestRepoMonogram(name) }
        }
      )
    },
    [projectsByPlace]
  )
}
