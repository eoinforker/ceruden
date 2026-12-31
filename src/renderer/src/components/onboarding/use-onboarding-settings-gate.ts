import { useCallback, useLayoutEffect } from 'react'
import { useAppStore } from '@/store/index'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import {
  isTelemetryInstallId,
  parseOnboardingAgentSurfaceCohort
} from '../../../../shared/telemetry/telemetry-settings-types'
import type { GlobalSettings } from '../../../../shared/settings/global-settings-types'

// A profile switch relaunches the renderer. Keep committed identity through flow remounts,
// and bind it to the first active profile ID if settings arrived before profile metadata.
let rendererProfileCohort: { profileId: string | null; isTreatment: boolean } | undefined

function matchesRendererProfile(profileId: string | null): boolean {
  return rendererProfileCohort?.profileId == null || rendererProfileCohort.profileId === profileId
}

export function useOnboardingSettingsGate(settings: GlobalSettings | null) {
  const profileId = useAppStoreKey('activeCerudenProfileId')
  const settingsAvailable = settings !== null
  const telemetry = settings?.telemetry
  const hydratedTreatment =
    isTelemetryInstallId(telemetry?.installId) &&
    parseOnboardingAgentSurfaceCohort(telemetry?.onboardingAgentSurfaceCohort) === 'treatment'
  const isTreatment =
    matchesRendererProfile(profileId) &&
    (settingsAvailable ? hydratedTreatment : rendererProfileCohort?.isTreatment === true)
  useLayoutEffect(() => {
    if (matchesRendererProfile(profileId) && (settingsAvailable || rendererProfileCohort)) {
      rendererProfileCohort = { profileId, isTreatment }
    }
  }, [isTreatment, profileId, settingsAvailable])

  // Check the store at action time in case the previous confirmation is still mounted.
  const canNavigate = useCallback(() => {
    const current = useAppStore.getState()
    return (
      !isTreatment ||
      (current.settings !== null && matchesRendererProfile(current.activeCerudenProfileId))
    )
  }, [isTreatment])
  return { waitingForSettings: isTreatment && !settingsAvailable, canNavigate }
}
