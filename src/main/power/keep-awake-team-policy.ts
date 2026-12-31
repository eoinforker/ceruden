import { CERUDEN_CLOUD_TEAM_POLICY_FLAGS } from '../../shared/ceruden-profiles/ceruden-cloud-team-policy'
import { isTeamFeatureBlocked } from '../ceruden-profiles/cloud-auth/active-team-capabilities'

export function isKeepAwakeBlockedByTeam(): boolean {
  return isTeamFeatureBlocked(CERUDEN_CLOUD_TEAM_POLICY_FLAGS.keepAwake)
}
