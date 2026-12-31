// Remember repeatable deployment refusals per app version; host-fixable settings must be reprobed.

export class CerudendHostUnsupportedError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'CerudendHostUnsupportedError'
  }
}

export class CerudendArtifactsUnavailableError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'CerudendArtifactsUnavailableError'
  }
}

export class CerudendStdioBridgeUnavailableError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'CerudendStdioBridgeUnavailableError'
  }
}

export const CERUDEND_TUNNEL_UNAVAILABLE_REASON = 'ssh_tunnel_unavailable'
export const CERUDEND_WINDOWS_LAUNCH_REFUSED_CODE = 'cerudend_windows_launch_refused'
export const CERUDEND_WINDOWS_COMMAND_LINE_UNSAFE_CODE = 'cerudend_windows_command_line_unsafe'

export type CerudendHostUnavailableReason =
  | 'unsupported_host'
  | 'artifacts_unavailable'
  | 'libc_unidentified'
  | 'runtime_self_test'
  | 'runtime_noexec'
  | 'windows_build_unsupported'
  | 'windows_no_extractor'
  | 'security_software'
  | 'native_preflight'
  | typeof CERUDEND_TUNNEL_UNAVAILABLE_REASON

const UNAVAILABLE_BY_ERROR_NAME: Record<string, CerudendHostUnavailableReason> = {
  CerudendHostUnsupportedError: 'unsupported_host',
  CerudendArtifactsUnavailableError: 'artifacts_unavailable',
  CerudendRemoteLaunchUnsupportedError: 'unsupported_host',
  UnidentifiedHostLibcError: 'libc_unidentified',
  RemoteNodeRuntimeSelfTestError: 'runtime_self_test',
  RemoteNodeRuntimeNoexecError: 'runtime_noexec',
  RemoteWindowsBuildUnsupportedError: 'windows_build_unsupported',
  RemoteNodeRuntimeNoExtractorError: 'windows_no_extractor',
  RemoteNodeRuntimeSecurityModifiedError: 'security_software',
  CerudendStdioBridgeUnavailableError: CERUDEND_TUNNEL_UNAVAILABLE_REASON,
  CerudendWindowsLaunchRefusedError: 'unsupported_host',
  CerudendWindowsCommandLineError: 'unsupported_host'
}

// Native preflight, PTY self-test and permanent Windows refusals repeat; transient races do not.
const UNAVAILABLE_BY_DEFERRAL_CODE: Record<string, CerudendHostUnavailableReason> = {
  cerudend_candidate_preflight_failed: 'native_preflight',
  cerudend_activation_pty_self_test_failed: 'native_preflight',
  [CERUDEND_WINDOWS_LAUNCH_REFUSED_CODE]: 'unsupported_host',
  [CERUDEND_WINDOWS_COMMAND_LINE_UNSAFE_CODE]: 'unsupported_host'
}

// Reprobed on every connect, so fixing or upgrading the host needs no new Ceruden version.
const FIXABLE_ON_HOST: ReadonlySet<string> = new Set<CerudendHostUnavailableReason>([
  'runtime_noexec',
  'windows_build_unsupported',
  'windows_no_extractor'
])

export function isCerudendHostUnavailableFixableOnHost(reason: string): boolean {
  return FIXABLE_ON_HOST.has(reason)
}

export function cerudendCandidateLaunchFailureCode(error: unknown): string {
  const code = error instanceof Error && 'code' in error ? error.code : undefined
  return code === CERUDEND_WINDOWS_LAUNCH_REFUSED_CODE ||
    code === CERUDEND_WINDOWS_COMMAND_LINE_UNSAFE_CODE
    ? code
    : 'cerudend_candidate_launch_failed'
}

export function classifyCerudendHostUnavailable(
  failure: unknown
): CerudendHostUnavailableReason | null {
  if (failure instanceof Error) {
    return UNAVAILABLE_BY_ERROR_NAME[failure.name] ?? null
  }
  if (failure && typeof failure === 'object' && 'code' in failure) {
    const code = failure.code
    return typeof code === 'string' ? (UNAVAILABLE_BY_DEFERRAL_CODE[code] ?? null) : null
  }
  return null
}
