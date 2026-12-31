// The picked host's approval rules, the calls waiting on the owner and the latest activity.
import { useCallback, useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import type { RuntimeClientTarget } from '../../../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import { botToolErrorMessage } from '@/components/bots/bot-tools-client'
import {
  listWaitingApprovals,
  readAgentActivity,
  readAgentPolicy,
  resolveApproval,
  writeAgentPolicy,
  type AgentActivityEntry,
  type AgentPolicy,
  type ApprovalAnswer,
  type WaitingApproval
} from '@/runtime/agent-policy/agent-policy-client'
import { isMcpMethodMissing } from '@/runtime/mcp-servers/mcp-servers-client'

const REFRESH_MS = 5_000
const ACTIVITY_ROWS = 20

type Loaded = {
  policy: AgentPolicy
  waiting: WaitingApproval[]
  activity: AgentActivityEntry[]
  names: Record<string, string>
}

export type AgentApprovalsState =
  | { status: 'loading' }
  | { status: 'unsupported' }
  | { status: 'error'; message: string }
  | ({ status: 'ready' } & Loaded)

export function useAgentApprovals(target: RuntimeClientTarget): {
  state: AgentApprovalsState
  busy: boolean
  reload: () => void
  save: (policy: AgentPolicy) => void
  answer: (id: string, answer: ApprovalAnswer) => void
} {
  const [state, setState] = useState<AgentApprovalsState>({ status: 'loading' })
  const [busy, setBusy] = useState(false)
  // Drops reads that a newer read or a save has overtaken.
  const latest = useRef(0)

  const read = useCallback(async (): Promise<void> => {
    const turn = ++latest.current
    try {
      const [policy, waiting, activity] = await Promise.all([
        readAgentPolicy(target),
        listWaitingApprovals(target),
        readAgentActivity(target, ACTIVITY_ROWS)
      ])
      if (turn === latest.current) {
        setState({
          status: 'ready',
          policy,
          waiting,
          activity: activity.entries,
          names: activity.names
        })
      }
    } catch (error) {
      if (turn === latest.current) {
        setState(
          isMcpMethodMissing(error)
            ? { status: 'unsupported' }
            : { status: 'error', message: botToolErrorMessage(error) }
        )
      }
    }
  }, [target])

  // oxlint-disable-next-line react-doctor/effect-needs-cleanup -- cleanup clears the refresh timer and stops the next one.
  useEffect(() => {
    let timer = 0
    let stopped = false
    const run = async (): Promise<void> => {
      if (document.visibilityState === 'visible') {
        await read()
      }
      if (!stopped) {
        timer = window.setTimeout(() => void run(), REFRESH_MS)
      }
    }
    void run()
    return () => {
      stopped = true
      latest.current += 1
      window.clearTimeout(timer)
    }
  }, [read])

  const change = (work: () => Promise<unknown>): void => {
    latest.current += 1
    setBusy(true)
    void work()
      .catch((error: unknown) => toast.error(botToolErrorMessage(error)))
      .then(read)
      .finally(() => setBusy(false))
  }

  return {
    state,
    busy,
    reload: () => void read(),
    save: (policy) => {
      setState((current) => (current.status === 'ready' ? { ...current, policy } : current))
      change(() => writeAgentPolicy(target, policy))
    },
    answer: (id, answer) => change(() => resolveApproval(target, id, answer))
  }
}
