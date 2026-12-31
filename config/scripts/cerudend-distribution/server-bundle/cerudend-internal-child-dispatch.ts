import { resolve } from 'node:path'
import process from 'node:process'
import { pathToFileURL } from 'node:url'
import type { CerudenInternalChildName } from '../../../../src/shared/runtime/cerudend-internal-child'

export async function dispatchCerudendInternalMainChild(
  childName: Exclude<CerudenInternalChildName, 'cli'>,
  remainingArgs: readonly string[]
): Promise<void> {
  // Normalize argv so each child entry sees the standard `[execPath, entryName, ...args]` layout.
  process.argv = [process.argv[0] ?? 'cerudend', childName, ...remainingArgs]
  switch (childName) {
    case 'daemon-entry':
      await import('../../../../src/main/daemon/daemon-entry')
      return
    case 'daemon-relay-entry':
      await import('../../../../src/main/daemon/daemon-relay-entry')
      return
    case 'session-scanner-service-entry':
      await import('../../../../src/main/ai-vault/scan-service/session-scanner-service-entry')
      return
    case 'computer-sidecar':
      await import('../../../../src/main/computer/computer-sidecar')
      break
    case 'backend-entry':
      await import('../../../../src/main/backend/backend-entry')
      break
    case 'utility-worker-host-entry':
      await import('../../../../src/main/utility-worker-host/utility-worker-host-entry')
      break
    case 'plugin-host-entry':
      await import('../../../../src/main/plugins/workers/plugin-host-entry')
      break
    case 'run-script': {
      const scriptPath = remainingArgs[0]
      if (!scriptPath) {
        process.stderr.write('Missing script path for --ceruden-internal-child run-script\n')
        process.exit(1)
      }
      const resolvedPath = resolve(scriptPath)
      process.argv = [process.argv[0] ?? process.execPath, resolvedPath, ...remainingArgs.slice(1)]
      await import(pathToFileURL(resolvedPath).href)
      break
    }
    case 'stdio-bridge': {
      const { runCerudendInternalStdioBridge } = await import('./cerudend-internal-remote-probes')
      runCerudendInternalStdioBridge(remainingArgs[0])
      break
    }
    case 'read-readiness-pid': {
      const { runCerudendInternalReadReadinessPid } =
        await import('./cerudend-internal-remote-probes')
      runCerudendInternalReadReadinessPid(remainingArgs[0])
      break
    }
    case 'owner-admission': {
      const { runCerudendInternalOwnerAdmission } =
        await import('./cerudend-internal-remote-probes')
      runCerudendInternalOwnerAdmission(remainingArgs[0])
      break
    }
    case 'cross-ns-socket-probe': {
      const { runCerudendInternalCrossNsSocketProbe } =
        await import('./cerudend-internal-cross-ns-probe')
      runCerudendInternalCrossNsSocketProbe(remainingArgs[0], remainingArgs[1], remainingArgs[2])
      break
    }
  }
}
