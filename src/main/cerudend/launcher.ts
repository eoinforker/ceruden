import { createHash } from 'node:crypto'
import { readFileSync, realpathSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { CERUDEND_SERVER_ENTRY_FILENAME } from '../../shared/remote-runtime/cerudend-distribution/cerudend-artifacts'
import {
  assertCerudendServerRuntime,
  handoffToBundledCerudend
} from './runtime-launch/cerudend-bundled-runtime'
import { CERUDEND_EXIT_CONFIGURATION } from './serve-startup/cerudend-configuration-exit'
import { enableCerudendCompileCache } from './runtime-launch/cerudend-compile-cache'

declare const CERUDEND_SERVER_SHA256: string

let loadServer: (() => Promise<void>) | undefined

try {
  if (!handoffToBundledCerudend()) {
    assertCerudendServerRuntime()
    const entry = realpathSync(process.argv[1] ?? __filename)
    const server = join(dirname(entry), CERUDEND_SERVER_ENTRY_FILENAME)
    if (
      createHash('sha256').update(readFileSync(server)).digest('hex') !== CERUDEND_SERVER_SHA256
    ) {
      throw new Error('The Ceruden server does not match its launcher')
    }
    loadServer = async () => {
      await enableCerudendCompileCache(dirname(entry))
      createRequire(entry)(server)
    }
  }
} catch (error) {
  console.error('cerudend: failed to launch:', error)
  process.exit(CERUDEND_EXIT_CONFIGURATION)
}

void loadServer?.()
