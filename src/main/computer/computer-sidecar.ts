import {
  assertComputerUseLaunchAllowed,
  assertComputerUseParamsAllowed,
  assertComputerUseSnapshotAllowed,
  assertComputerUseWindowsAllowed
} from './computer-app-policy-store'
import { computerProviderUnavailableMessage } from './computer-provider-unavailable-message'
import { currentComputerProvider, shutdownComputerProviders } from './computer-provider-lifecycle'
import { RuntimeClientError } from './runtime-client-error'
import { ComputerTreeBaselines } from './computer-snapshot-tree-diff'
import type { ComputerProviderCapabilities } from '../../shared/computer/computer-use-runtime-types'
import { computerTypeTextTargetUnsupportedMessage } from '../../shared/computer/computer-use-type-text-target'

type SidecarRequest = {
  id: number
  method: string
  params?: Record<string, unknown>
}

// Handle IPC disconnect too: Windows SIGTERM does not run JavaScript signal handlers.
process.once('disconnect', shutdownProviders)
process.once('SIGTERM', () => {
  shutdownProviders()
  process.exit(0)
})
process.once('SIGINT', () => {
  shutdownProviders()
  process.exit(130)
})
process.once('beforeExit', shutdownProviders)

const treeBaselines = new ComputerTreeBaselines()

process.on('message', (message: unknown) => {
  void handleMessage(message)
})

async function handleMessage(message: unknown): Promise<void> {
  if (!isRequest(message)) {
    return
  }

  try {
    const result = await dispatch(message.method, message.params ?? {})
    process.send?.({ id: message.id, ok: true, result })
  } catch (error) {
    const mapped = errorToResponse(error)
    process.send?.({ id: message.id, ok: false, error: mapped })
  }
}

async function dispatch(method: string, params: Record<string, unknown>): Promise<unknown> {
  const provider = currentComputerProvider()
  if (!provider) {
    throw new RuntimeClientError(
      'unsupported_capability',
      computerProviderUnavailableMessage(process.platform)
    )
  }

  switch (method) {
    case 'capabilities': {
      return withTreeDiffCapability(await provider.capabilities())
    }
    case 'listApps': {
      return await provider.listApps()
    }
    case 'launchApp': {
      await assertComputerUseParamsAllowed(params)
      const launched = await provider.launchApp(params)
      await assertComputerUseLaunchAllowed(launched)
      return launched
    }
    case 'listWindows': {
      await assertComputerUseParamsAllowed(params)
      const windows = await provider.listWindows(params)
      await assertComputerUseWindowsAllowed(windows)
      return windows
    }
    case 'getAppState': {
      await assertComputerUseParamsAllowed(params)
      const snapshot = await provider.snapshot(params)
      await assertComputerUseSnapshotAllowed(snapshot)
      return treeBaselines.apply(params, snapshot)
    }
    case 'click':
    case 'performSecondaryAction':
    case 'scroll':
    case 'drag':
    case 'pressKey':
    case 'hotkey':
    case 'pasteText':
    case 'setValue': {
      await assertComputerUseParamsAllowed(params)
      const result = await provider.action(method, params)
      await assertComputerUseSnapshotAllowed(result)
      return treeBaselines.apply(params, result)
    }
    case 'typeText': {
      await assertComputerUseParamsAllowed(params)
      if (params.elementIndex !== undefined) {
        const unsupported = computerTypeTextTargetUnsupportedMessage(await provider.capabilities())
        if (unsupported) {
          throw new RuntimeClientError('unsupported_capability', unsupported)
        }
      }
      const result = await provider.action('typeText', params)
      await assertComputerUseSnapshotAllowed(result)
      return treeBaselines.apply(params, result)
    }
    default:
      throw new RuntimeClientError(
        'invalid_argument',
        `unknown computer sidecar method '${method}'`
      )
  }
}

function withTreeDiffCapability(
  capabilities: ComputerProviderCapabilities
): ComputerProviderCapabilities {
  const { supports } = capabilities
  return {
    ...capabilities,
    supports: { ...supports, observation: { ...supports.observation, treeDiff: true } }
  }
}

function isRequest(message: unknown): message is SidecarRequest {
  if (!message || typeof message !== 'object') {
    return false
  }
  const record = message as Record<string, unknown>
  return (
    typeof record.id === 'number' &&
    typeof record.method === 'string' &&
    (record.params === undefined || (typeof record.params === 'object' && record.params !== null))
  )
}

function errorToResponse(error: unknown): { code: string; message: string } {
  if (
    error instanceof Error &&
    'code' in error &&
    typeof (error as { code: unknown }).code === 'string'
  ) {
    return { code: (error as { code: string }).code, message: error.message }
  }
  return {
    code: 'accessibility_error',
    message: error instanceof Error ? error.message : String(error)
  }
}

function shutdownProviders(): void {
  shutdownComputerProviders()
}
