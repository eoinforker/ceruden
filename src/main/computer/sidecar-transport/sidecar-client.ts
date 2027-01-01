import type {
  ComputerActionResult,
  ComputerLaunchAppResult,
  ComputerListAppsResult,
  ComputerListWindowsResult,
  ComputerProviderCapabilities,
  ComputerSnapshotResult
} from '../../../shared/computer/computer-use-runtime-types'
import {
  normalizeComputerActionResult,
  rejectContradictedComputerAction
} from '../action-contracts/computer-action-verification-normalization'
import { validateComputerSidecarPasteText } from '../action-contracts/computer-sidecar-paste-validation'
import {
  assertComputerUseLaunchAllowed,
  assertComputerUseParamsAllowed,
  assertComputerUseSnapshotAllowed,
  assertComputerUseWindowsAllowed
} from '../computer-app-policy-store'
import { assertTeamAllowsComputerUse } from '../computer-team-policy'
import { getForkedChildEntryPath } from '../../worker-threads/forked-child-entry-path'
import { ComputerSidecarProcess, type ComputerSidecarMethod } from './computer-sidecar-process'

// Bundled beside cerudend.js on servers and under out/main on desktop.
export const COMPUTER_SIDECAR_ENTRY_FILENAME = 'computer-sidecar.js'

let sidecar: ComputerSidecarProcess | null = null

export async function callComputerSidecarListApps(): Promise<ComputerListAppsResult> {
  return (await getComputerSidecar().call('listApps', {})) as ComputerListAppsResult
}

export async function callComputerSidecarCapabilities(): Promise<ComputerProviderCapabilities> {
  return (await getComputerSidecar().call('capabilities', {})) as ComputerProviderCapabilities
}

export async function callComputerSidecarLaunchApp(
  params: unknown
): Promise<ComputerLaunchAppResult> {
  await assertComputerUseParamsAllowed(params)
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the sidecar returns the provider's launchApp result unchanged, like its sibling calls.
  const result = (await getComputerSidecar().call('launchApp', params)) as ComputerLaunchAppResult
  await assertComputerUseLaunchAllowed(result)
  return result
}

export async function callComputerSidecarListWindows(
  params: unknown
): Promise<ComputerListWindowsResult> {
  await assertComputerUseParamsAllowed(params)
  const result = (await getComputerSidecar().call(
    'listWindows',
    params
  )) as ComputerListWindowsResult
  await assertComputerUseWindowsAllowed(result)
  return result
}

export async function callComputerSidecarSnapshot(
  params: unknown
): Promise<ComputerSnapshotResult> {
  await assertComputerUseParamsAllowed(params)
  const result = (await getComputerSidecar().call('getAppState', params)) as ComputerSnapshotResult
  await assertComputerUseSnapshotAllowed(result)
  return result
}

export async function callComputerSidecarAction(
  method: Exclude<
    ComputerSidecarMethod,
    'capabilities' | 'listApps' | 'launchApp' | 'listWindows' | 'getAppState'
  >,
  params: unknown
): Promise<ComputerActionResult> {
  await assertComputerUseParamsAllowed(params)
  const validation = validateComputerSidecarPasteText(method, params)
  if (validation) {
    await validation
  }
  const result = rejectContradictedComputerAction(
    normalizeComputerActionResult(
      (await getComputerSidecar().call(method, params)) as ComputerActionResult
    )
  )
  await assertComputerUseSnapshotAllowed(result)
  return result
}

function getComputerSidecar(): ComputerSidecarProcess {
  assertTeamAllowsComputerUse()
  if (!sidecar) {
    sidecar = new ComputerSidecarProcess(getForkedChildEntryPath(COMPUTER_SIDECAR_ENTRY_FILENAME))
  }
  return sidecar
}
