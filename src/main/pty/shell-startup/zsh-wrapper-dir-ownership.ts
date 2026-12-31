/** Accept real user ZDOTDIR directories (including intentionally empty ones); reject Ceruden wrappers. */
import { existsSync, statSync } from 'node:fs'
import { ZSH_WRAPPER_DIR_MARKER_FILE } from './shell-templates'

type EnvLike = Record<string, string | undefined>

export function isCerudenOwnedZshWrapperDir(dir: string): boolean {
  const normalized = dir.replace(/\/+$/, '')
  if (!normalized) {
    return false
  }
  return (
    existsSync(`${normalized}/${ZSH_WRAPPER_DIR_MARKER_FILE}`) ||
    normalized.endsWith('/shell-ready/zsh')
  )
}

function usableInheritedZdotdir(value: string | undefined): string | null {
  if (!value) {
    return null
  }
  const normalized = value.replace(/\/+$/, '')
  if (!normalized || isCerudenOwnedZshWrapperDir(normalized)) {
    return null
  }
  try {
    return statSync(normalized).isDirectory() ? value : null
  } catch {
    return null
  }
}

/** Keep absent ZDOTDIR absent: assigning HOME would change the environment inherited by child processes. */
export function resolveInheritedZdotdir(env: EnvLike): string | null {
  return (
    usableInheritedZdotdir(env.ZDOTDIR) ?? usableInheritedZdotdir(env.CERUDEN_ORIG_ZDOTDIR) ?? null
  )
}

export function inheritedZdotdirEnv(inherited: string | null): Record<string, string> {
  return inherited ? { CERUDEN_ORIG_ZDOTDIR: inherited } : {}
}
