// Original MIT clean-room implementation of ephemeral over-the-shoulder sharing for Ceruden.

export type ShoulderShareRole = 'read' | 'write'

export type ShoulderTargetKind = 'terminal' | 'browser' | 'preview'

export type ShoulderTarget = {
  readonly id: string
  readonly kind: ShoulderTargetKind
  readonly label: string
  readonly createdBySession: boolean
  readonly url?: string
}

export type ShoulderAuditEntry = {
  readonly seq: number
  readonly at: string
  readonly role: ShoulderShareRole
  readonly tokenId: string
  readonly method: string
  readonly path: string
  readonly action: string
  readonly status: number
  readonly detail?: string
}

export type ShoulderAuditInput = {
  readonly role: ShoulderShareRole
  readonly tokenId: string
  readonly method: string
  readonly path: string
  readonly action: string
  readonly status: number
  readonly detail?: string
  readonly redactToken?: string
  readonly redactTokens?: readonly string[]
}

export type ShoulderSession = {
  readonly id: string
  readonly label: string
  readonly createdAt: number
  readonly expiresAt: number
  readonly revokedAt: number | null
  readonly disconnectedAt: number | null
  readonly lastActivityAt: number
  readonly ownedTargetIds: readonly string[]
  readonly auditCount: number
  readonly readTokenId: string
  readonly writeTokenId: string
}

export type ShoulderSessionGrant = {
  readonly session: ShoulderSession
  readonly readToken: string
  readonly writeToken: string
}

export type CreateShoulderSessionOptions = {
  readonly label?: string
  readonly ttlMs?: number
  readonly initialOwnedTargetIds?: readonly string[]
}

export type ResolvedShoulderSession = {
  readonly session: ShoulderSession
  readonly role: ShoulderShareRole
  readonly tokenId: string
}

export type ShoulderSessionStatusView = {
  readonly id: string
  readonly label: string
  readonly role: ShoulderShareRole
  readonly createdAt: string
  readonly expiresAt: string
  readonly ttlRemainingMs: number
  readonly targets: readonly ShoulderTarget[]
  readonly ownedTargetIds: readonly string[]
  readonly auditCount: number
}

export type ShoulderActionRequest = {
  readonly type: string
  readonly targetId?: string
  readonly payload?: Record<string, unknown>
}

export type ShoulderOpenTargetRequest = {
  readonly kind: ShoulderTargetKind
  readonly label?: string
  readonly url?: string
  readonly options?: Record<string, unknown>
}

export type ShoulderSnapshot = {
  readonly capturedAt: string
  readonly targets: readonly ShoulderTarget[]
  readonly data?: unknown
}

export type ShoulderTargetAdapter = {
  listTargets(sessionId: string): Promise<readonly ShoulderTarget[]> | readonly ShoulderTarget[]
  snapshot(
    sessionId: string,
    options?: { readonly targetId?: string }
  ): Promise<ShoulderSnapshot> | ShoulderSnapshot
  performAction(sessionId: string, action: ShoulderActionRequest): unknown
  openTarget(
    sessionId: string,
    request: ShoulderOpenTargetRequest
  ): Promise<ShoulderTarget> | ShoulderTarget
  closeTarget(sessionId: string, targetId: string): Promise<void> | void
}

export type SweptShoulderSession = {
  readonly sessionId: string
  readonly ownedTargetIds: readonly string[]
}

export type ShoulderRegistryOptions = {
  readonly defaultTtlMs?: number
  readonly maxTtlMs?: number
  readonly maxAuditEntries?: number
  readonly orphanGraceMs?: number
  readonly now?: () => number
  readonly onOrphanSwept?: (entry: SweptShoulderSession) => void
  readonly onSessionDisposed?: (entry: SweptShoulderSession) => void
}

export type ShoulderSessionRegistry = {
  createSession(options?: CreateShoulderSessionOptions): ShoulderSessionGrant
  verifyToken(token: string): ResolvedShoulderSession | null
  getSession(sessionId: string): ShoulderSession | null
  revoke(sessionId: string): boolean
  markDisconnected(sessionId: string): boolean
  registerOwnedTarget(sessionId: string, targetId: string): boolean
  isOwnedTarget(sessionId: string, targetId: string): boolean
  unregisterOwnedTarget(sessionId: string, targetId: string): boolean
  recordAudit(sessionId: string, entry: ShoulderAuditInput): ShoulderAuditEntry | null
  getAuditLog(sessionId: string): readonly ShoulderAuditEntry[]
  sweepOrphans(): readonly SweptShoulderSession[]
  size(): number
  dispose(): void
}

export type ShoulderServerOptions = {
  readonly adapter: ShoulderTargetAdapter
  /**
   * Optional externally managed registry. When provided, the caller retains ownership
   * of its lifecycle and must wire `onOrphanSwept` and disposal cleanup to `adapter.closeTarget`.
   */
  readonly registry?: ShoulderSessionRegistry
  readonly registryOptions?: ShoulderRegistryOptions
  readonly host?: string
  readonly port?: number
  readonly allowNonLoopback?: boolean
  /** Extra allowed `Host` header entries (`hostname` or `hostname:port`), e.g. Tailscale MagicDNS. */
  readonly allowedHosts?: readonly string[]
  readonly maxBodyBytes?: number
  readonly now?: () => number
}

export type ShoulderServerHandle = {
  readonly host: string
  readonly port: number
  readonly baseUrl: string
  readonly registry: ShoulderSessionRegistry
  urlForToken(token: string): string
  dispose(): Promise<void>
}
