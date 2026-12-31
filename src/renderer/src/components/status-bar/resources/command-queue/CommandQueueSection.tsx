import { useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { useTranslate } from '@/i18n/use-translate'
import { callRuntimeRpc } from '@/runtime/rpc/calls/runtime-rpc-call'
import { installWindowVisibilityInterval } from '@/lib/window-activity/window-visibility-interval'
import type { CommandQueueView } from '../../../../../../shared/command-queue/command-queue'
import type { RuntimeClientTarget } from '../../../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import { CommandQueueList } from './CommandQueueList'

const POLL_MS = 2_000

/** The queue of the computer the panel shows, kept fresh while it is on screen. */
export function CommandQueueSection({
  environmentId
}: {
  environmentId: string | null
}): React.JSX.Element | null {
  const t = useTranslate()
  const [shown, setShown] = useState<{
    environmentId: string | null
    view: CommandQueueView
    at: number
  } | null>(null)
  const refreshRef = useRef<() => void>(() => {})
  useEffect(() => {
    let left = false
    let asking = false
    const target = targetOf(environmentId)
    const refresh = (): void => {
      if (asking) {
        return
      }
      asking = true
      void callRuntimeRpc<CommandQueueView>(target, 'commandQueue.list')
        // An older server has no queue to show.
        .catch(() => null)
        .then((view) => {
          asking = false
          if (!left) {
            setShown(view ? { environmentId, view, at: Date.now() } : null)
          }
        })
    }
    refreshRef.current = refresh
    const stopAsking = installWindowVisibilityInterval({ run: refresh, intervalMs: POLL_MS })
    return () => {
      left = true
      stopAsking()
    }
  }, [environmentId])
  if (!shown || shown.environmentId !== environmentId) {
    return null
  }
  const stop = (id: string): void => {
    void callRuntimeRpc(targetOf(environmentId), 'commandQueue.stop', { id })
      .catch((error: unknown) => {
        toast.error(
          error instanceof Error && error.message.trim()
            ? error.message
            : t('commandQueue.stopFailed', 'Could not stop command.')
        )
      })
      .then(() => refreshRef.current())
  }
  return <CommandQueueList view={shown.view} now={shown.at} onStop={stop} />
}

function targetOf(environmentId: string | null): RuntimeClientTarget {
  return environmentId ? { kind: 'environment', environmentId } : { kind: 'local' }
}
