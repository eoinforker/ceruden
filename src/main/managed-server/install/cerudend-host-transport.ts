import type { SshTarget } from '../../../shared/remote-runtime/ssh/ssh-types'
import type { WslCerudendHostTarget } from '../../wsl/cerudend/wsl-cerudend-host-target'
import type { RemoteInstallTransport } from './remote-install-transport'
import type { CerudendLaunchDetach } from './cerudend-remote-launch'

/** Host target for in-place local Linux cerudend management without SSH or WSL. */
export type LocalCerudendHostTarget = {
  readonly kind: 'local'
  readonly id: string
  readonly label: string
}

/** Only id/label have the same meaning across host kinds. */
export type CerudendHostTarget = SshTarget | WslCerudendHostTarget | LocalCerudendHostTarget

export function isWslCerudendHostTarget(
  target: CerudendHostTarget
): target is WslCerudendHostTarget {
  return 'kind' in target && target.kind === 'wsl'
}

export function isLocalCerudendHostTarget(
  target: CerudendHostTarget
): target is LocalCerudendHostTarget {
  return 'kind' in target && target.kind === 'local'
}

export function isSshCerudendHostTarget(target: CerudendHostTarget): target is SshTarget {
  return !isWslCerudendHostTarget(target) && !isLocalCerudendHostTarget(target)
}

export type CerudendHostTransport = RemoteInstallTransport & {
  readonly cleanupTransport?: CerudendHostTransport
  /** Verify bytes in a new private payload. The caller owns publication and cleanup. */
  readonly uploadPrivatePayload?: (
    source: string,
    destination: string,
    signal?: AbortSignal
  ) => Promise<void>
  getTarget(): CerudendHostTarget
  /** Absent on SSH, which detaches with nohup. */
  readonly cerudendLaunchDetach?: CerudendLaunchDetach
  /** Pass client-only host facts at launch; SSH adds none. */
  readonly cerudendLaunchEnv?: (
    launch: CerudendLaunchEnvRequest
  ) => Promise<readonly CerudendLaunchEnvEntry[]>
  /** The same host with `signal` also cancelling every command; its cleanup transport stays uncancelled. */
  readonly withOperationSignal?: (signal: AbortSignal) => CerudendHostTransport
  /** POSIX transport whose every host command first runs the fence statement. */
  readonly withCommandFence?: (fence: string) => CerudendHostTransport
  /** True when exec channels forward an SSH agent over a persistent SSH session (ssh2 or ControlMaster). */
  readonly hasPersistentAgentForwarding?: () => boolean
  /** True once the underlying SSH session has been permanently disposed. */
  readonly isDisposed?: () => boolean
  /** Current SSH connection status when backed by an SshConnection. */
  readonly getState?: () => { status: string }
}

/** The slot being launched; entries only its own build understands must check the version. */
export type CerudendLaunchEnvRequest = { readonly fullVersion: string }

/** `keep-existing` applies the value only when the launching shell has none, so a user's own setting wins. */
export type CerudendLaunchEnvEntry = readonly [name: string, value: string, mode?: 'keep-existing']
