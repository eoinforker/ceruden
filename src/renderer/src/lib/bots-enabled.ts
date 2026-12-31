// Whether bots are on: the user's setting, unless their Ceruden Cloud team blocks them. Kept apart from the bot
// catalog so workspace activation and the app rail can read it without importing the catalog (which imports them).
import type { AppState } from '@/store/types'
import {
  isCerudenCloudTeamFeatureBlocked,
  CERUDEN_CLOUD_TEAM_POLICY_FLAGS
} from '../../../shared/ceruden-profiles/ceruden-cloud-team-policy'

export function selectBotsEnabled(
  state: Pick<AppState, 'settings' | 'cerudenProfileAuthStatus'>
): boolean {
  return (
    state.settings?.botsEnabled !== false &&
    !isCerudenCloudTeamFeatureBlocked(
      state.cerudenProfileAuthStatus,
      CERUDEN_CLOUD_TEAM_POLICY_FLAGS.bots
    )
  )
}
