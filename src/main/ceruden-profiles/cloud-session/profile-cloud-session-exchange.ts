import type {
  CerudenCloudCapabilities,
  CerudenCloudOrgSummary,
  CerudenProfileCloudSummary
} from '../../../shared/ceruden-profiles/ceruden-profiles'

export type CerudenCloudSessionExchangeResponse = {
  accessToken: string
  refreshToken: string
  expiresAt: number
  cloud: CerudenProfileCloudSummary
  organizations?: CerudenCloudOrgSummary[]
  capabilities: CerudenCloudCapabilities
  /** From a refresh that sent this install's machine id, on an auth service that issues it. */
  wakeToken?: CerudenCloudWakeToken
}

/** Opens the invite wake socket only; refused as any other token. */
export type CerudenCloudWakeToken = { token: string; expiresAt: number }
