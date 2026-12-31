import { useEffect, useState } from 'react'
import {
  MOBILE_CLONE_CANCEL_RUNTIME_CAPABILITY,
  MOBILE_PROJECT_ADMISSION_RUNTIME_CAPABILITY
} from '../../../src/shared/remote-runtime/protocol/mobile-runtime-capabilities'
import { useAddProjectBackClaim } from '../project-admission/use-add-project-back-claim'
import { useAddProjectFlow } from '../project-admission/use-add-project-flow'
import {
  projectCapabilities,
  type ProjectAdmissionHost
} from '../project-admission/use-project-admission-hosts'
import type { RpcClient } from '../transport/rpc/rpc-client-contract'
import type { NewThreadPlace } from './new-thread-places'
import { placeOfAddedProject } from './starter-place'

type HostClient = { hostId: string; client: RpcClient }

/** New thread's own "Add a project": the project lands and its thread starts. */
export function useNewThreadAddProject(args: {
  clients: readonly HostClient[]
  visible: boolean
  computerName?: (hostId: string) => string | undefined
  onAdded: (place: NewThreadPlace) => void
}) {
  const { clients, visible, computerName } = args
  const [admitting, setAdmitting] = useState<readonly (HostClient & { cancels: boolean })[]>([])
  useEffect(() => {
    if (!visible) {
      return
    }
    let live = true
    void Promise.all(
      clients.map(async (entry) => ({ entry, caps: await projectCapabilities(entry.client) }))
    ).then((answers) => {
      if (live) {
        setAdmitting(
          answers
            .filter(({ caps }) => caps.includes(MOBILE_PROJECT_ADMISSION_RUNTIME_CAPABILITY))
            .map(({ entry, caps }) => ({
              ...entry,
              cancels: caps.includes(MOBILE_CLONE_CANCEL_RUNTIME_CAPABILITY)
            }))
        )
      }
    })
    return () => {
      live = false
    }
  }, [clients, visible])
  const hosts: ProjectAdmissionHost[] = admitting.map(({ hostId, client, cancels }) => ({
    key: hostId,
    client,
    label: computerName?.(hostId) ?? '',
    supportsCloneCancel: cancels
  }))
  const flow = useAddProjectFlow({
    hosts,
    onAdded: (repo, host, _tag, current) => {
      // A clone that lands once its view is gone is only a new project, not a thread to open.
      if (current && flow.page !== null) {
        args.onAdded(placeOfAddedProject(host.key, repo))
      }
    },
    onExit: () => undefined
  })
  useAddProjectBackClaim(flow)
  return { flow, canAdd: hosts.length > 0 }
}
