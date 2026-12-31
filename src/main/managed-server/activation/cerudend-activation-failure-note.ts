/** Why this desktop's last activation on a host failed, so a fence it left behind can say so instead of only "may still be working". In process only; cleared once an activation or recovery settles. */
import { redactSecretLike } from '../../../shared/crash-reporting/crash-report-redaction'
import { errorMessage } from '../../../shared/errors/error-message'
import { ellipsizeCodeUnits } from '../../../shared/text/surrogate-safe-text-slice'
import type { CerudendRemoteExecTarget } from '../install/cerudend-remote-runtime-control'
import { cerudendActivationTransactionRoot } from './cerudend-activation-transaction'

const MAX_REASON_LENGTH = 240

type NoteTarget = CerudendRemoteExecTarget & { remoteHome: string }

const failures = new Map<string, string>()

/** Null when the host can't name itself; a note must never replace the error it describes. */
function cerudendActivationHostKey(options: NoteTarget): string | null {
  try {
    const target = options.conn.getTarget()
    const kind = 'kind' in target ? target.kind : 'ssh'
    return `${kind}:${target.id}\0${cerudendActivationTransactionRoot(options.host, options.remoteHome)}`
  } catch {
    return null
  }
}

/** The message's first line, with tokens and keys redacted: never a stack or an environment. */
export function shortCerudendActivationFailureReason(error: unknown): string {
  const firstLine = errorMessage(error).split(/\r?\n/u)[0]?.trim() ?? ''
  return ellipsizeCodeUnits(redactSecretLike(firstLine), MAX_REASON_LENGTH)
}

export function noteCerudendActivationFailure(options: NoteTarget, error: unknown): void {
  const key = cerudendActivationHostKey(options)
  const reason = shortCerudendActivationFailureReason(error)
  if (key !== null && reason) {
    failures.set(key, reason)
  }
}

export function clearCerudendActivationFailure(options: NoteTarget): void {
  const key = cerudendActivationHostKey(options)
  if (key !== null) {
    failures.delete(key)
  }
}

export function lastCerudendActivationFailure(options: NoteTarget): string | null {
  const key = cerudendActivationHostKey(options)
  return key === null ? null : (failures.get(key) ?? null)
}
