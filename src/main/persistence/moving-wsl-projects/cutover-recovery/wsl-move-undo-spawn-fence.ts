import type { RuntimeRpcFailure } from '../../../../shared/remote-runtime/rpc/runtime-rpc-envelope'
import { translateMain } from '../../../i18n/main-i18n'

/**
 * While "Use on this computer again" stops a project's terminals on its WSL host, this window's
 * host panes must not start them again. An open host pane whose terminal the stop killed resumes
 * its agent on the host; the reloaded window then resumes it here too.
 */
const HOST_SPAWN_METHODS: ReadonlySet<string> = new Set([
  'terminal.create',
  'terminal.createAgentSession',
  'terminal.ensureAgentSession',
  'terminal.split',
  'agentSession.create',
  'agentSession.ensure',
  'agentSession.restartResume',
  'agentSession.restartContinue'
])

const fences = new Map<string, Set<symbol>>()

export function isHostSpawnFencedForWslMoveUndo(environmentId: string, method: string): boolean {
  return HOST_SPAWN_METHODS.has(method) && (fences.get(environmentId)?.size ?? 0) > 0
}

export function wslMoveUndoSpawnFencedResponse(
  environment: { runtimeId?: string | null },
  method: string
): RuntimeRpcFailure {
  return {
    id: method,
    ok: false,
    error: {
      code: 'wsl_move_undo_in_progress',
      message: translateMain(
        'wslMove.undo.spawnFenced',
        'This project is moving back to this computer; its terminals start here.'
      )
    },
    _meta: { runtimeId: environment.runtimeId ?? null }
  }
}
