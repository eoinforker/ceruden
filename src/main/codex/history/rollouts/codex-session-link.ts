import { linkSync, symlinkSync } from 'node:fs'
import { isCodexRolloutHeldForDeletion } from './codex-rollout-deletion-guard'

function errorCode(error: unknown): unknown {
  return typeof error === 'object' && error !== null && 'code' in error ? error.code : undefined
}

function hardlinkCodexSessionFile(
  sourcePath: string,
  targetPath: string
): 'linked' | 'source-missing' | 'failed' {
  if (isCodexRolloutHeldForDeletion(sourcePath)) {
    return 'failed'
  }
  try {
    // Codex resume ignores symlinked JSONL sessions; hardlinks keep one resumable log.
    linkSync(sourcePath, targetPath)
    return 'linked'
  } catch (error) {
    return errorCode(error) === 'ENOENT' ? 'source-missing' : 'failed'
  }
}

export function tryHardlinkCodexSessionFile(sourcePath: string, targetPath: string): boolean {
  return hardlinkCodexSessionFile(sourcePath, targetPath) === 'linked'
}

export function linkCodexSessionFile(sourcePath: string, targetPath: string): boolean {
  const hardlink = hardlinkCodexSessionFile(sourcePath, targetPath)
  // A held source, or one deleted since it was listed, must not get a (dangling) symlink.
  if (hardlink !== 'failed' || isCodexRolloutHeldForDeletion(sourcePath)) {
    return hardlink === 'linked'
  }
  try {
    // Cross-volume hardlinks fail; symlinks still prevent copy divergence.
    symlinkSync(sourcePath, targetPath, process.platform === 'win32' ? 'file' : undefined)
    return true
  } catch (error) {
    console.warn('[codex-session-bridge] Failed to link Codex session:', sourcePath, error)
  }
  return false
}
