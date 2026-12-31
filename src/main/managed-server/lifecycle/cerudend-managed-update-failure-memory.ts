// Remember failures only for this session so restarting retries once.
export type CerudendUpdateFailureHost = { kind: 'ssh' | 'wsl'; id: string }

export type CerudendUpdateFailure = { code: string; reason: string }

const failedThisLaunch = new Map<string, CerudendUpdateFailure>()

function key(host: CerudendUpdateFailureHost): string {
  return `${host.kind}:${host.id}`
}

export function recordCerudendUpdateFailedThisLaunch(
  host: CerudendUpdateFailureHost,
  failure: CerudendUpdateFailure
): void {
  failedThisLaunch.set(key(host), failure)
}

export function cerudendUpdateFailureThisLaunch(
  host: CerudendUpdateFailureHost
): CerudendUpdateFailure | null {
  return failedThisLaunch.get(key(host)) ?? null
}

export function cerudendUpdateFailedThisLaunch(host: CerudendUpdateFailureHost): boolean {
  return failedThisLaunch.has(key(host))
}

export function clearCerudendUpdateFailedThisLaunch(host: CerudendUpdateFailureHost): void {
  failedThisLaunch.delete(key(host))
}
