import { useAppStoreKey } from '@/store/use-app-store-keys'
import {
  isCerudenCloudTeamFeatureBlocked,
  type CerudenCloudTeamFeatureFlag
} from '../../../shared/ceruden-profiles/ceruden-cloud-team-policy'

export function useCerudenTeamFeatureBlocked(flag: CerudenCloudTeamFeatureFlag): boolean {
  return useAppStoreKey('cerudenProfileAuthStatus', (cerudenProfileAuthStatus) =>
    isCerudenCloudTeamFeatureBlocked(cerudenProfileAuthStatus, flag)
  )
}
