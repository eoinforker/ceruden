// The `layout.apply` call itself: one intent to a main, answered once the frame holding it is in.
import { callRuntimeRpc } from '@/runtime/rpc/calls/runtime-rpc-call'
import {
  afterLayoutFrame,
  layoutFramePositionKey
} from '@/runtime/workspace-layout/frames/layout-frame-position'
import { hasRuntimeRpcErrorCode } from '../../../../../shared/remote-runtime/rpc/runtime-rpc-error-code'
import {
  RECIPE_VM_OPEN_HOLD_MS,
  RUNTIME_ENVIRONMENT_WAKING_ERROR_CODE
} from '../../../../../shared/remote-runtime/recipe-vm-wake'
import type { RuntimeClientTarget } from '../../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import type { LayoutApplyReply } from '../../../../../shared/workspace-layout/workspace-layout-command-types'
import type { WindowLayoutCommand } from './layout-apply-send'

/** `answer` gets the reply once the frame holding it is in, or null when the call failed; `replied` runs as the reply arrives. */
export function callLayoutApply(
  target: RuntimeClientTarget,
  worktreeId: string,
  command: WindowLayoutCommand,
  answer: (reply: LayoutApplyReply | null) => void,
  replied?: () => void,
  call?: () => Promise<LayoutApplyReply>,
  positionKey?: string
): void {
  void (
    call?.() ??
    onceAwake(() =>
      callRuntimeRpc<LayoutApplyReply>(target, 'layout.apply', {
        command: { ...command, workspace: worktreeId }
      })
    )
  )
    .then(
      (reply) => {
        replied?.()
        afterLayoutFrame(
          reply.frameSeq,
          () => answer(reply),
          positionKey ?? layoutFramePositionKey(target)
        )
      },
      (error: unknown) => {
        // Thrown writes roll back; indeterminate disk writes may leave minted panes main’s frames draw. Never replay a possibly applied intent.
        console.warn(`[layout-owner] ${command.type} refused: call_failed`, errorMessage(error))
        answer(null)
      }
    )
    // A throwing handler is not a failed call; it must not run the fallback too.
    .catch((error: unknown) => {
      console.warn(`[layout-owner] ${command.type} handler threw:`, errorMessage(error))
    })
}

const WAKE_RETRY_MS = 1_000

/** The host refuses a waking computer's call before dialing it, so only that refusal is safe to send again. */
async function onceAwake<T>(call: () => Promise<T>): Promise<T> {
  const deadline = Date.now() + RECIPE_VM_OPEN_HOLD_MS
  for (;;) {
    try {
      return await call()
    } catch (error) {
      if (
        !hasRuntimeRpcErrorCode(error, RUNTIME_ENVIRONMENT_WAKING_ERROR_CODE) ||
        Date.now() > deadline
      ) {
        throw error
      }
    }
    await new Promise((resolve) => setTimeout(resolve, WAKE_RETRY_MS))
  }
}

function errorMessage(error: unknown): unknown {
  return error instanceof Error ? error.message : error
}
