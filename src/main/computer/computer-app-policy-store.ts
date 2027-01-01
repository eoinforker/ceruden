import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { getAppEnvironment, hasAppEnvironment } from '../../shared/app-lifecycle/app-environment'
import type {
  ComputerActionResult,
  ComputerLaunchAppResult,
  ComputerListWindowsResult,
  ComputerSnapshotResult
} from '../../shared/computer/computer-use-runtime-types'
import {
  assertComputerUseTargetAllowed,
  normalizeAllowedApps,
  parseAllowedAppsList,
  type ComputerUseAppPolicy,
  type ComputerUseAppTarget
} from './sensitive-apps-policy'

export const COMPUTER_USE_ALLOWED_APPS_ENV = 'CERUDEN_COMPUTER_USE_ALLOWED_APPS'
export const COMPUTER_USE_POLICY_PATH_ENV = 'CERUDEN_COMPUTER_USE_POLICY_PATH'
const POLICY_FILENAME = 'computer-use-policy.json'

let policyOverride: ComputerUseAppPolicy | null = null

export function setComputerUseAppPolicyOverride(policy: ComputerUseAppPolicy | null): void {
  policyOverride = policy
}

export function resolveComputerUsePolicyPath(): string | null {
  const envPath = process.env[COMPUTER_USE_POLICY_PATH_ENV]?.trim()
  if (envPath) {
    return envPath
  }
  if (hasAppEnvironment()) {
    return join(getAppEnvironment().getPath('userData'), POLICY_FILENAME)
  }
  return null
}

function readObjectField(target: object, key: string): unknown {
  return Object.getOwnPropertyDescriptor(target, key)?.value
}

async function readAllowedAppsFromFile(filePath: string): Promise<string[]> {
  try {
    const parsed: unknown = JSON.parse(await readFile(filePath, 'utf8'))
    if (!parsed || typeof parsed !== 'object') {
      return []
    }
    const raw = readObjectField(parsed, 'allowedApps')
    if (!Array.isArray(raw)) {
      return []
    }
    return normalizeAllowedApps(raw.filter((entry): entry is string => typeof entry === 'string'))
  } catch {
    return []
  }
}

export async function readComputerUseAppPolicy(): Promise<ComputerUseAppPolicy> {
  if (policyOverride) {
    return policyOverride
  }
  const fromEnv = parseAllowedAppsList(process.env[COMPUTER_USE_ALLOWED_APPS_ENV])
  if (fromEnv.length > 0) {
    return { allowedApps: fromEnv }
  }
  const filePath = resolveComputerUsePolicyPath()
  if (!filePath) {
    return {}
  }
  const fromFile = await readAllowedAppsFromFile(filePath)
  return fromFile.length > 0 ? { allowedApps: fromFile } : {}
}

function extractTargetFromComputerParams(params: unknown): ComputerUseAppTarget {
  if (!params || typeof params !== 'object') {
    return {}
  }
  const rawApp = readObjectField(params, 'app')
  const rawBundleId = readObjectField(params, 'bundleId')
  const rawWindowTitle = readObjectField(params, 'windowTitle')
  const rawCaptureScope = readObjectField(params, 'captureScope')
  const rawWholeScreen = readObjectField(params, 'wholeScreen')
  const rawFullScreen = readObjectField(params, 'fullScreen')
  const rawIsLocked = readObjectField(params, 'isLocked')

  const app = typeof rawApp === 'string' ? rawApp : undefined
  const bundleId = typeof rawBundleId === 'string' ? rawBundleId : undefined
  const windowTitle = typeof rawWindowTitle === 'string' ? rawWindowTitle : undefined
  const captureScope =
    rawCaptureScope === 'screen' ||
    rawCaptureScope === 'whole-screen' ||
    rawCaptureScope === 'window'
      ? rawCaptureScope
      : rawWholeScreen === true || rawFullScreen === true
        ? 'whole-screen'
        : undefined
  return { app, bundleId, windowTitle, captureScope, isLocked: rawIsLocked === true }
}

export async function assertComputerUseParamsAllowed(
  params: unknown,
  policy?: ComputerUseAppPolicy
): Promise<void> {
  assertComputerUseTargetAllowed(
    extractTargetFromComputerParams(params),
    policy ?? (await readComputerUseAppPolicy())
  )
}

export async function assertComputerUseSnapshotAllowed(
  result: ComputerSnapshotResult | ComputerActionResult,
  policy?: ComputerUseAppPolicy
): Promise<void> {
  assertComputerUseTargetAllowed(
    {
      name: result.snapshot.app.name,
      bundleId: result.snapshot.app.bundleId,
      windowTitle: result.snapshot.window.title,
      captureScope: 'window'
    },
    policy ?? (await readComputerUseAppPolicy())
  )
}

export async function assertComputerUseLaunchAllowed(
  result: ComputerLaunchAppResult,
  policy?: ComputerUseAppPolicy
): Promise<void> {
  assertComputerUseTargetAllowed(
    {
      name: result.app.name,
      bundleId: result.app.bundleId,
      captureScope: 'window'
    },
    policy ?? (await readComputerUseAppPolicy())
  )
}

export async function assertComputerUseWindowsAllowed(
  result: ComputerListWindowsResult,
  policy?: ComputerUseAppPolicy
): Promise<void> {
  const resolvedPolicy = policy ?? (await readComputerUseAppPolicy())
  assertComputerUseTargetAllowed(
    {
      name: result.app.name,
      bundleId: result.app.bundleId,
      captureScope: 'window'
    },
    resolvedPolicy
  )
  for (const win of result.windows) {
    assertComputerUseTargetAllowed(
      {
        name: win.app.name,
        bundleId: win.app.bundleId,
        windowTitle: win.title,
        captureScope: 'window'
      },
      resolvedPolicy
    )
  }
}
