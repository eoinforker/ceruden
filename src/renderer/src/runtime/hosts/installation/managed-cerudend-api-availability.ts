import type { ManagedCerudendPreloadApi } from '../../../../../preload/api/runtime/managed-cerudend-api'
import { isWebClientLocation } from '@/app-shell/platform/web-client-location'

/** Web fallback stubs cannot manage SSH hosts. */
export function getManagedCerudendApi(): ManagedCerudendPreloadApi | undefined {
  return isWebClientLocation() ? undefined : window.api.runtimeEnvironments.managedCerudend
}
