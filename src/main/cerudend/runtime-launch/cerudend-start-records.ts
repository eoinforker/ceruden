import { mkdir, stat } from 'node:fs/promises'
import { join } from 'node:path'
import process from 'node:process'
import { CERUDEND_MANAGED_ACTIVATION_ROOT_ENV } from '../../../shared/remote-runtime/serve-supervisor/cerudend-managed-launch-env'
import { resolveUserDataPath } from '../host-runtime/cerudend-app-paths'

export const CERUDEND_START_RECORDS_DIRNAME = 'engine-start'

/**
 * Where a server may keep what makes its next start quicker: its own slot when managed, otherwise
 * its profile, so app bundles and packages stay unwritten. Null when others could write there,
 * because compiled code is loaded from it.
 */
export async function cerudendStartRecordsDirectory(
  slotDirectory: string,
  env: NodeJS.ProcessEnv = process.env,
  userDataPath: string = resolveUserDataPath()
): Promise<string | null> {
  if (env[CERUDEND_MANAGED_ACTIVATION_ROOT_ENV]) {
    return slotDirectory
  }
  // Without POSIX modes nothing here can prove the folder is private.
  if (process.platform === 'win32') {
    return null
  }
  const records = join(userDataPath, CERUDEND_START_RECORDS_DIRNAME)
  try {
    await mkdir(records, { recursive: true, mode: 0o700 })
    const mine = await Promise.all([userDataPath, records].map(isWrittenOnlyByThisUser))
    return mine.every(Boolean) ? records : null
  } catch {
    return null
  }
}

async function isWrittenOnlyByThisUser(directory: string): Promise<boolean> {
  const { uid, mode } = await stat(directory)
  return uid === process.getuid?.() && (mode & 0o022) === 0
}
