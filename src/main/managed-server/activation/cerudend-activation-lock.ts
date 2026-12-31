// Retain journal and fence until one serving slot is proven; release removes both, while only recovery may take retained state over.
import { randomUUID } from 'node:crypto'
import {
  execCerudendRemote,
  withoutAbortSignal,
  type CerudendRemoteExecTarget
} from '../install/cerudend-remote-runtime-control'
import { isUnconfirmedSshCommandTermination } from '../../ssh/remote-exec/remote-exec-command'
import { acquireInstallLock, RemoteInstallLockBusyError } from '../install/remote-install-lock'
import {
  orphanInstallLockCommand,
  probeInstallLockExistsCommand
} from '../install/remote-install-lock-commands'
import { quotePosixShell } from '../../../shared/shell/launch/shell-argument-quoting'
import {
  CERUDEND_FENCE_OWNER_FILENAME,
  posixCerudendFenceOwnedTest,
  runWithCerudendFence,
  type CerudendFence
} from './cerudend-activation-fence-scope'
import {
  cerudendRemoteBaseDir,
  cerudendWindowsHomeOpCommand
} from '../install/cerudend-remote-windows-node'
import { forgetHeldCerudendFence, rememberHeldCerudendFence } from './cerudend-held-fence-tokens'
import { exitedOwnLockProof } from './cerudend-exited-own-lock'
import { isWindowsRemoteHost } from '../../ssh/remote-host/ssh-remote-platform'
import {
  cerudendActivationFenceLockDir,
  cerudendActivationTransactionPath,
  cerudendActivationTransactionRoot
} from './cerudend-activation-transaction'
import {
  readCerudendActivationTransaction,
  writeCerudendActivationTransaction
} from './cerudend-activation-transaction-store'
import {
  clearCerudendActivationFailure,
  noteCerudendActivationFailure
} from './cerudend-activation-failure-note'

const CERUDEND_ACTIVATION_MAX_READINESS_TIMEOUT_MS = 5 * 60_000

export type CerudendActivationLockOptions = CerudendRemoteExecTarget & { remoteHome: string }

export type CerudendActivationLockControl = {
  /** Retain on throw once a journal describes possibly changed host state. */
  retainOnError(): void
  /** Retain on success too when serving-slot ownership remains unproven. */
  retain(): void
  /** Release even on later throw once the recorded slot is proven restored. */
  recovered(): void
}

/** Bound readiness below the stale-lock window so live waiters do not look abandoned. */
export function resolveCerudendActivationReadinessTimeout(
  configured: number | undefined,
  fallback: number
): number {
  const timeout = configured ?? fallback
  if (
    !Number.isSafeInteger(timeout) ||
    timeout <= 0 ||
    timeout > CERUDEND_ACTIVATION_MAX_READINESS_TIMEOUT_MS
  ) {
    throw new Error(
      `cerudend readiness timeout must be an integer from 1 to ${CERUDEND_ACTIVATION_MAX_READINESS_TIMEOUT_MS}ms`
    )
  }
  return timeout
}

// Tolerate brief concurrent work without stalling the lifecycle queue for a full stale window.
const CERUDEND_ACTIVATION_FENCE_WAIT_MS = 5_000

/** Report held after a brief wait; token identifies this generation for subsequent recovery proof. */
export async function withCerudendActivationLock<T>(
  options: CerudendActivationLockOptions,
  run: (control: CerudendActivationLockControl) => Promise<T>,
  held: () => T | Promise<T>,
  token: string = randomUUID()
): Promise<T> {
  const lockRoot = cerudendActivationTransactionRoot(options.host, options.remoteHome)
  rememberHeldCerudendFence(token)
  try {
    await acquireInstallLock(options.conn, lockRoot, options.host, {
      signal: options.signal,
      relayGcClaim: false,
      // Unresolved state ownership cannot become safe through age alone.
      allowStaleTakeover: false,
      waitTimeoutMs: CERUDEND_ACTIVATION_FENCE_WAIT_MS,
      owner: { fileName: CERUDEND_FENCE_OWNER_FILENAME, token }
    })
  } catch (error) {
    if (error instanceof RemoteInstallLockBusyError) {
      forgetHeldCerudendFence(token)
      return await held()
    }
    throw error
  }
  const fence = activationFence(options, token)
  let retainOnError = false
  let retain = false
  try {
    const result = await runWithCerudendFence(fence, () =>
      run({
        retainOnError: () => {
          retainOnError = true
        },
        retain: () => {
          retain = true
        },
        recovered: () => {
          retainOnError = false
        }
      })
    )
    await (retain ? orphanRetainedFence(options, fence) : releaseActivationFence(options, fence))
    // This run settled; an older failure no longer explains a busy fence.
    clearCerudendActivationFailure(options)
    return result
  } catch (error) {
    // A fence this leaves behind reads as busy until it ages; recovery names this cause then.
    noteCerudendActivationFailure(options, error)
    // Unconfirmed host work may still mutate state, so do not age its fence.
    if (!isUnconfirmedSshCommandTermination(error)) {
      await (
        retainOnError
          ? orphanRetainedFence(options, fence)
          : // Released: a fence still busy later is another run's, which this failure doesn't explain.
            releaseActivationFence(options, fence).then(() =>
              clearCerudendActivationFailure(options)
            )
      ).catch((releaseError: unknown) => {
        console.warn(
          `[cerudend] Failed to release activation lock after an error: ${releaseError instanceof Error ? releaseError.message : String(releaseError)}`
        )
      })
    }
    throw error
  }
}

/** Recover stale, previous-boot or proven exited-own fences; a fresh live owner remains busy. */
export async function withStaleCerudendActivationRecoveryLock<T>(
  options: CerudendActivationLockOptions,
  run: (control: Pick<CerudendActivationLockControl, 'retain'>) => Promise<T>
): Promise<T> {
  const lockRoot = cerudendActivationTransactionRoot(options.host, options.remoteHome)
  const token = randomUUID()
  rememberHeldCerudendFence(token)
  // Takeover replaces the token so the predecessor can neither act nor release.
  await acquireInstallLock(options.conn, lockRoot, options.host, {
    signal: options.signal,
    relayGcClaim: false,
    allowStaleTakeover: true,
    waitTimeoutMs: 0,
    owner: { fileName: CERUDEND_FENCE_OWNER_FILENAME, token },
    exitedOwner: exitedOwnLockProof(options, {
      baseDir: cerudendRemoteBaseDir(options.host, options.remoteHome),
      guardsStateMutation: true
    })
  }).catch((error: unknown) => {
    if (error instanceof RemoteInstallLockBusyError) {
      forgetHeldCerudendFence(token)
    }
    throw error
  })
  const fence = activationFence(options, token)
  let retain = false
  let result: T
  try {
    result = await runWithCerudendFence(fence, async () => {
      await adoptInterruptedJournal(options)
      return run({ retain: () => (retain = true) })
    })
  } catch (error) {
    // Failed recovery retains ownership fencing until one serving slot is proven.
    if (!isUnconfirmedSshCommandTermination(error)) {
      await orphanRetainedFence(options, fence).catch(() => undefined)
    }
    throw error
  }
  await (retain ? orphanRetainedFence(options, fence) : releaseActivationFence(options, fence))
  return result
}

/** Adopt the journal into this generation so release recognizes it as owned. */
async function adoptInterruptedJournal(options: CerudendActivationLockOptions): Promise<void> {
  const journal = await readCerudendActivationTransaction(options).catch(() => null)
  if (journal) {
    await writeCerudendActivationTransaction(options, journal)
  }
}

function activationFence(options: CerudendActivationLockOptions, token: string): CerudendFence {
  return { lockDir: cerudendActivationFenceLockDir(options.host, options.remoteHome), token }
}

/** Age retained, finished work for immediate recovery; token guards prevent aging a successor's fence. */
async function orphanRetainedFence(
  options: CerudendActivationLockOptions,
  fence: CerudendFence
): Promise<void> {
  try {
    await runWithCerudendFence(fence, () =>
      execCerudendRemote(
        activationCleanupTarget(options),
        orphanInstallLockCommand(options.host, fence.lockDir)
      )
    )
    forgetHeldCerudendFence(fence.token)
  } catch (error) {
    // Failed orphan marking keeps the fence held until its normal stale window expires.
    console.warn(
      `[cerudend] Could not mark a retained activation fence as ownerless: ${String(error)}`
    )
  }
}

/** Failed probes throw; unreadable must never mean unfenced. */
export async function cerudendActivationFenceExists(
  options: CerudendActivationLockOptions
): Promise<boolean> {
  const lockDir = cerudendActivationFenceLockDir(options.host, options.remoteHome)
  const answer = (
    await execCerudendRemote(options, probeInstallLockExistsCommand(options.host, lockDir))
  ).trim()
  if (answer !== 'LOCKED' && answer !== 'OPEN') {
    throw new Error('The activation fence probe returned no verifiable answer.')
  }
  return answer === 'LOCKED'
}

export function releaseCerudendActivationFence(
  options: CerudendActivationLockOptions,
  token: string
): Promise<void> {
  return releaseActivationFence(options, activationFence(options, token))
}

/** Remove only this generation: journal first, then rename the owned lock aside before deletion. */
async function releaseActivationFence(
  options: CerudendActivationLockOptions,
  fence: CerudendFence
): Promise<void> {
  const lockRoot = cerudendActivationTransactionRoot(options.host, options.remoteHome)
  const journal = cerudendActivationTransactionPath(options.host, options.remoteHome)
  // Cancellation must not prevent releasing a fence already proven unnecessary.
  const target = activationCleanupTarget(options)
  const command = isWindowsRemoteHost(options.host)
    ? cerudendWindowsHomeOpCommand(options.host, options.remoteHome, 'fence-release', [
        fence.lockDir,
        journal,
        fence.token
      ])
    : posixReleaseFenceCommand(fence, journal, lockRoot)
  const answer = (await execCerudendRemote(target, command)).trim()
  forgetHeldCerudendFence(fence.token)
  if (answer.endsWith('SUPERSEDED')) {
    console.warn(
      '[cerudend] A newer run had taken this activation fence over; it was left in place.'
    )
  }
}

function activationCleanupTarget(
  options: CerudendActivationLockOptions
): CerudendActivationLockOptions {
  return { ...withoutAbortSignal(options), conn: options.conn.cleanupTransport ?? options.conn }
}

/** Rename then check ownership, restoring foreign entries so stalled release cannot delete a successor's state. */
export function posixReleaseFenceCommand(
  fence: CerudendFence,
  journal: string,
  lockRoot: string
): string {
  const lock = quotePosixShell(fence.lockDir)
  const journalPath = quotePosixShell(journal)
  const stamp = quotePosixShell(journalFenceStamp(fence.token))
  return [
    `${posixCerudendFenceOwnedTest(fence)} || { echo SUPERSEDED; exit 0; };`,
    `ja=${journalPath}.release.$$;`,
    `if mv ${journalPath} "$ja" 2>/dev/null; then`,
    `grep -qF ${stamp} "$ja" || mv -n "$ja" ${journalPath} 2>/dev/null; rm -f "$ja"; fi;`,
    `la=${lock}.released.$$;`,
    `if mv ${lock} "$la" 2>/dev/null; then`,
    `if [ "$(cat "$la"/${CERUDEND_FENCE_OWNER_FILENAME} 2>/dev/null)" = ${quotePosixShell(fence.token)} ]; then rm -rf "$la";`,
    `else mv -n "$la" ${lock} 2>/dev/null; fi; fi;`,
    `rmdir ${quotePosixShell(lockRoot)} 2>/dev/null; echo RELEASED`
  ].join(' ')
}

function journalFenceStamp(token: string): string {
  return `"fenceToken": ${JSON.stringify(token)}`
}
