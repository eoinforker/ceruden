import { join } from 'node:path'
import { hashCerudendLauncher } from '../../../shared/remote-runtime/cerudend-distribution/cerudend-build-identity'
import { CERUDEND_LAUNCHER_FILENAME } from '../../../shared/remote-runtime/cerudend-distribution/cerudend-artifacts'

export function computeLocalCerudendBuildHash(localCerudendDir: string): string {
  return hashCerudendLauncher(join(localCerudendDir, CERUDEND_LAUNCHER_FILENAME))
}
