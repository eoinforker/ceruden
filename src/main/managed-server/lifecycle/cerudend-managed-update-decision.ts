import {
  compareAppVersions,
  isValidAppVersion
} from '../../../shared/app-lifecycle/identity/app-version'
import type { CerudendManagedPastLiveTerminals } from '../../../shared/remote-runtime/cerudend-lifecycle/cerudend-managed-runtime'
import type { CerudendActivationRecord } from '../activation/cerudend-activation-record'
import type { CerudendUpdateForce } from '../activation/cerudend-update-plan'
import {
  refuseCerudendHostDowngrade,
  type CerudendHostVersionRefusal
} from '../activation/cerudend-host-version-admission'

export type ManagedCerudendAutoUpdateSkip =
  | 'current'
  | 'no-template'
  | 'rolled-back'
  | 'failed-before'
  | 'migrating'
  | CerudendHostVersionRefusal

/** Connect honors all skips; Update retries local failures/rollbacks; Force also lifts version skips. */
export type CerudendUpdateIntent = 'connect' | 'update' | 'force'

export type ManagedCerudendAutoUpdatePlan =
  | { action: 'update' }
  | { action: 'skip'; reason: ManagedCerudendAutoUpdateSkip }

export function planManagedCerudendAutoUpdate(input: {
  record: CerudendActivationRecord
  candidateVersion: string | null
  appVersion: string
  failedBefore: boolean
}): ManagedCerudendAutoUpdatePlan {
  const { record, candidateVersion } = input
  if (!candidateVersion) {
    return { action: 'skip', reason: 'no-template' }
  }
  if (record.active === candidateVersion) {
    return { action: 'skip', reason: 'current' }
  }
  if (record.rolledBackFrom === candidateVersion) {
    return { action: 'skip', reason: 'rolled-back' }
  }
  const refusal = refuseCerudendHostDowngrade(record, candidateVersion, input.appVersion)
  if (refusal) {
    return { action: 'skip', reason: refusal }
  }
  // A stopped host has no serving fallback; retry even after a prior failed attempt.
  if (record.active === null && record.previous !== null) {
    return { action: 'update' }
  }
  return input.failedBefore ? { action: 'skip', reason: 'failed-before' } : { action: 'update' }
}

export function planCerudendUpdateForIntent(
  intent: CerudendUpdateIntent,
  input: Parameters<typeof planManagedCerudendAutoUpdate>[0]
): ManagedCerudendAutoUpdatePlan {
  if (intent === 'force') {
    return { action: 'update' }
  }
  if (intent === 'connect') {
    return planManagedCerudendAutoUpdate(input)
  }
  const { rolledBackFrom: _retried, ...record } = input.record
  return planManagedCerudendAutoUpdate({ ...input, record, failedBefore: false })
}

/** Full force over an uncounted census ends terminals cerudend runs itself, so it needs a confirmation, never a bare force. */
export function managedCerudendUpdateForce(input: {
  force?: boolean
  pastLiveTerminals?: CerudendManagedPastLiveTerminals
  /** The caller confirmed terminals cerudend runs itself end, as CLI `--force --yes` does. */
  endInProcessTerminals?: boolean
}): CerudendUpdateForce | undefined {
  if (input.pastLiveTerminals) {
    return input.pastLiveTerminals.uncounted ? true : 'live-terminals'
  }
  if (!input.force) {
    return input.force
  }
  return input.endInProcessTerminals === true ? true : 'live-terminals'
}

export function admitCerudendRecordForIntent(
  intent: CerudendUpdateIntent,
  appVersion: string
): (record: CerudendActivationRecord, candidateVersion: string) => string | null {
  return (record, candidateVersion) =>
    cerudendUpdateSkipRefusal(
      planCerudendUpdateForIntent(intent, {
        record,
        candidateVersion,
        appVersion,
        failedBefore: false
      }),
      record,
      candidateVersion,
      appVersion
    )
}

export function cerudendUpdateSkipRefusal(
  plan: ManagedCerudendAutoUpdatePlan,
  record: CerudendActivationRecord,
  candidateVersion: string,
  appVersion: string
): string | null {
  if (plan.action !== 'skip' || plan.reason === 'current') {
    return null
  }
  return plan.reason === 'rolled-back'
    ? `This host's server rolled back from ${candidateVersion}, so a connect does not activate ` +
        'it again; choose Update or Force to retry it.'
    : `Ceruden ${record.activeAppVersion} last ran this host's server, newer than this ` +
        `Ceruden (${appVersion}). Update Ceruden to start it.`
}

/** Content hashes cannot order updates: compare Ceruden versions, or for legacy hosts offer only this desktop's previously deferred build. */
export function availableManagedCerudendUpdate(input: {
  record: CerudendActivationRecord
  candidateVersion: string | null
  appVersion: string
  /** The build this desktop's last Update or connect deferred on this host. */
  deferredCandidateVersion: string | null
}): string | null {
  const { record, candidateVersion, appVersion } = input
  const hostAppVersion = record.activeAppVersion
  if (!candidateVersion || record.active === null || !isValidAppVersion(appVersion)) {
    return null
  }
  const ordered = hostAppVersion
    ? isValidAppVersion(hostAppVersion) && compareAppVersions(appVersion, hostAppVersion) >= 0
    : input.deferredCandidateVersion === candidateVersion
  if (!ordered) {
    return null
  }
  // Connect rules: a build the user rolled back from is not advertised again.
  const plan = planManagedCerudendAutoUpdate({
    record,
    candidateVersion,
    appVersion,
    failedBefore: false
  })
  return plan.action === 'update' ? candidateVersion : null
}

/** Update anyway was confirmed over one incumbent build; a build activated since then voids it. */
export function admitConfirmedIncumbent(
  admit: (record: CerudendActivationRecord, candidateVersion: string) => string | null,
  incumbentVersion: string | null
): (record: CerudendActivationRecord, candidateVersion: string) => string | null {
  return (record, candidateVersion) =>
    record.active !== incumbentVersion
      ? "This host's server changed since the update was confirmed. Review it and update again."
      : admit(record, candidateVersion)
}
