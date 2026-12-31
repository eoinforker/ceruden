// Original MIT clean-room implementation of ephemeral over-the-shoulder sharing for Ceruden.

export { renderShoulderGuide, type ShoulderGuideInput } from './guide-text'
export {
  createShoulderHttpServer,
  DEFAULT_SHOULDER_HOST,
  DEFAULT_SHOULDER_MAX_BODY_BYTES
} from './http-server'
export {
  createShoulderSessionRegistry,
  DEFAULT_SHOULDER_TTL_MS,
  MAX_SHOULDER_AUDIT_ENTRIES,
  MAX_SHOULDER_TTL_MS,
  SHOULDER_ORPHAN_GRACE_MS,
  SHOULDER_TOKEN_BYTES
} from './session-registry'
export type {
  CreateShoulderSessionOptions,
  ResolvedShoulderSession,
  ShoulderActionRequest,
  ShoulderAuditEntry,
  ShoulderAuditInput,
  ShoulderOpenTargetRequest,
  ShoulderRegistryOptions,
  ShoulderServerHandle,
  ShoulderServerOptions,
  ShoulderSession,
  ShoulderSessionGrant,
  ShoulderSessionRegistry,
  ShoulderSessionStatusView,
  ShoulderShareRole,
  ShoulderSnapshot,
  ShoulderTarget,
  ShoulderTargetAdapter,
  ShoulderTargetKind,
  SweptShoulderSession
} from './types'
