import { useRef, useState } from 'react'
import { toast } from 'sonner'
import { useMountedRef } from '@/hooks/useMountedRef'
import { activateAiVaultStructuredSession } from '@/lib/agent-session/open/activate-ai-vault-structured-session'
import { activateAndRevealWorkspace } from '@/lib/workspace/activation/worktree-activation'
import { callRuntimeRpc } from '@/runtime/rpc/calls/runtime-rpc-call'
import type { HostedUnfinishedItem } from './UnfinishedWorkList'
import { UnfinishedWorkPanel } from './UnfinishedWorkPanel'
import {
  readUnfinishedWork,
  unfinishedTarget,
  type UnfinishedWorkReading
} from './unfinished-work-client'

/** Looked up only when opened, since a reading asks git about workspaces. */
export function UnfinishedWorkSection(): React.JSX.Element {
  const mountedRef = useMountedRef()
  const [open, setOpen] = useState(false)
  const [reading, setReading] = useState<UnfinishedWorkReading | null>()
  const latest = useRef(0)
  const load = (): void => {
    setReading(undefined)
    const asked = ++latest.current
    void readUnfinishedWork()
      .catch(() => null)
      .then((found) => {
        if (mountedRef.current && asked === latest.current) {
          setReading(found)
        }
      })
  }
  const toggle = (): void => {
    setOpen(!open)
    if (open) {
      return
    }
    load()
  }
  const openItem = ({ chat, workspaceId, environmentId }: HostedUnfinishedItem): void => {
    if (!chat) {
      activateAndRevealWorkspace(workspaceId)
      return
    }
    void activateAiVaultStructuredSession(
      { structuredSession: { workspaceId, sessionId: chat.sessionId } },
      undefined,
      unfinishedTarget(environmentId)
    ).catch((error: unknown) => {
      toast.error(error instanceof Error ? error.message : String(error))
    })
  }
  const dismiss = (item: HostedUnfinishedItem): void => {
    setReading(
      (shown) => shown && { ...shown, items: shown.items.filter((other) => other !== item) }
    )
    // A host that fails to save only shows the row again next time.
    void callRuntimeRpc(unfinishedTarget(item.environmentId), 'unfinished.dismiss', {
      key: item.key,
      fingerprint: item.fingerprint
    }).catch(() => undefined)
  }
  return (
    <UnfinishedWorkPanel
      open={open}
      reading={reading}
      onToggle={toggle}
      onRetry={load}
      onOpen={openItem}
      onDismiss={dismiss}
    />
  )
}
