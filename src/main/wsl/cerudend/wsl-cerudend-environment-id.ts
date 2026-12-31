import { wslDistroHolderKey } from '../discovery/wsl-distro-holder-record'
import type { WslCerudendHostTarget } from './wsl-cerudend-host-target'

const WSL_CERUDEND_ENVIRONMENT_ID_PREFIX = 'wsl:'

/** Every registered WSL host's environment id. */
export function defaultWslCerudendEnvironmentId(distro: string): string {
  return `${WSL_CERUDEND_ENVIRONMENT_ID_PREFIX}${wslDistroHolderKey(distro)}`
}

/** Synchronous, for callers that only hold an environment id. */
export function isWslCerudendEnvironmentId(environmentId: string): boolean {
  return environmentId.startsWith(WSL_CERUDEND_ENVIRONMENT_ID_PREFIX)
}

/** The deploy target for a distro; an explicit environment id or label wins. */
export function wslCerudendHostTarget(
  distro: string,
  options: { environmentId?: string; label?: string }
): WslCerudendHostTarget {
  return {
    kind: 'wsl',
    id: options.environmentId ?? defaultWslCerudendEnvironmentId(distro),
    distro,
    label: options.label ?? distro
  }
}
