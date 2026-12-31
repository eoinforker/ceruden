import { posix, win32 } from 'node:path'
import { resolveAbsoluteDirOverride } from '../../shared/file-access/absolute-dir-override'

export function expandLeadingHomePath(
  input: string,
  home: string,
  platform: NodeJS.Platform = process.platform
): string {
  const path = platform === 'win32' ? win32 : posix
  if (input === '~') {
    return home
  }
  if (input.startsWith(`~${path.sep}`) || (platform === 'win32' && input.startsWith('~/'))) {
    return home ? path.join(home, input.slice(2)) : input
  }
  return input
}

/** Trimmed, tilde-expanded directory override, or undefined when empty or relative (#13082). */
export function resolveHomeDirOverride(
  value: string | undefined,
  home: string,
  platform: NodeJS.Platform = process.platform
): string | undefined {
  return (
    resolveAbsoluteDirOverride(
      expandLeadingHomePath(value?.trim() ?? '', home, platform),
      '',
      platform
    ) || undefined
  )
}
