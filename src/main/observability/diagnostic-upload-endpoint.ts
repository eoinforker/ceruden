export function resolveDiagnosticBuildTokenEndpoint(): string | null {
  const endpoint =
    typeof CERUDEN_DIAGNOSTICS_TOKEN_URL !== 'undefined'
      ? CERUDEN_DIAGNOSTICS_TOKEN_URL
      : // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: tests set this optional global; its value is checked below.
        ((globalThis as { CERUDEN_DIAGNOSTICS_TOKEN_URL?: string | null })
          .CERUDEN_DIAGNOSTICS_TOKEN_URL ?? null)
  return typeof endpoint === 'string' && endpoint.length > 0 ? endpoint : null
}

export function resolveDiagnosticBuildIdentity(): 'stable' | 'rc' | null {
  const ident =
    typeof CERUDEN_BUILD_IDENTITY !== 'undefined'
      ? CERUDEN_BUILD_IDENTITY
      : // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: tests set this optional global; its value is checked below.
        ((globalThis as { CERUDEN_BUILD_IDENTITY?: 'stable' | 'rc' | null })
          .CERUDEN_BUILD_IDENTITY ?? null)
  return ident === 'stable' || ident === 'rc' ? ident : null
}

export function resolveDiagnosticTokenEndpoint(): string | null {
  const buildEndpoint = resolveDiagnosticBuildTokenEndpoint()
  // Pin official builds to the support endpoint named by the UI, regardless of user environment.
  if (resolveDiagnosticBuildIdentity()) {
    return buildEndpoint
  }
  const fromEnv = process.env.CERUDEN_DIAGNOSTICS_TOKEN_URL
  if (fromEnv && fromEnv.length > 0) {
    return fromEnv
  }
  return buildEndpoint
}

export function resolveDiagnosticCerudenChannel(): 'stable' | 'rc' | 'dev' {
  const ident = resolveDiagnosticBuildIdentity()
  if (ident === 'stable' || ident === 'rc') {
    return ident
  }
  return 'dev'
}
