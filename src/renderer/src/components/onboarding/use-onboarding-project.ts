import { useCallback, useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { useMountedRef } from '@/hooks/useMountedRef'
import { useAppStore } from '@/store'
import { appStoreActions } from '@/store/actions'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import {
  getRepoHostIdentity,
  type HostScopedRepoKey
} from '../../../../shared/repository/repo-host-identity'
import type { FoundProject } from './found-projects'
import type { Repo } from '../../../../shared/repository/repo-types'

const HOME_FOLDER_NAMES = new Set(['Home', 'Ceruden Home'])

/** The starter folder every new profile gets isn't something the person is working on. */
export function isStarterHome(repo: Pick<Repo, 'kind' | 'displayName'>): boolean {
  return repo.kind === 'folder' && HOME_FOLDER_NAMES.has(repo.displayName)
}

/** The project picked in setup; one added through a dialog counts once that dialog has closed. */
export function useOnboardingProject(onPicked: () => void) {
  const mountedRef = useMountedRef()
  const repos = useAppStoreKey('repos')
  const activeModal = useAppStoreKey('activeModal')
  const [picked, setPicked] = useState<HostScopedRepoKey | null>(null)
  const [adding, setAdding] = useState(false)
  const beforeAdd = useRef<ReadonlySet<HostScopedRepoKey> | null>(null)

  const pick = useCallback(
    (repo: Repo | null) => {
      beforeAdd.current = null
      setPicked(repo ? getRepoHostIdentity(repo) : null)
      onPicked()
    },
    [onPicked]
  )

  useEffect(() => {
    const before = beforeAdd.current
    if (!before || activeModal !== 'none') {
      return
    }
    const added = repos.find((repo) => !before.has(getRepoHostIdentity(repo)))
    if (added) {
      pick(added)
    }
  }, [activeModal, pick, repos])

  const watchForAdd = (): void => {
    beforeAdd.current = new Set(useAppStore.getState().repos.map(getRepoHostIdentity))
  }
  const addOther = (): void => {
    watchForAdd()
    appStoreActions.openModal('add-repo')
  }
  const openFolder = async (): Promise<void> => {
    watchForAdd()
    setAdding(true)
    const repo = await appStoreActions
      .addRepo()
      .catch((error: unknown) => {
        toast.error(error instanceof Error ? error.message : String(error))
        return null
      })
      .finally(() => {
        if (mountedRef.current) {
          setAdding(false)
        }
      })
    if (repo && beforeAdd.current && mountedRef.current) {
      pick(repo)
    }
  }

  const pickFound = async (found: FoundProject): Promise<void> => {
    watchForAdd()
    setAdding(true)
    // The history was read on this computer, whatever host new projects default to.
    const repo = await appStoreActions
      .addRepoPath(found.path, undefined, { runtimeEnvironmentId: null })
      .catch((error: unknown) => {
        toast.error(error instanceof Error ? error.message : String(error))
        return null
      })
      .finally(() => {
        if (mountedRef.current) {
          setAdding(false)
        }
      })
    if (repo && beforeAdd.current && mountedRef.current) {
      pick(repo)
    }
  }

  return {
    pickFound,
    project: repos.find((repo) => getRepoHostIdentity(repo) === picked) ?? null,
    projects: repos.filter((repo) => !isStarterHome(repo)),
    adding,
    pick,
    openFolder,
    addOther
  }
}
