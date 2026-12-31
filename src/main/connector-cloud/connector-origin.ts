import { cleanCloudServiceOrigin } from '../../shared/network/cloud-service-url'

// Ceruden does not default to an upstream connector host; set CERUDEN_CONNECTOR_URL to self-host.
export const DEFAULT_CONNECTOR_ORIGIN = ''

export function resolveConnectorOrigin(env: NodeJS.ProcessEnv, packaged: boolean): string {
  const configured = env.CERUDEN_CONNECTOR_URL?.trim() || env.PERIENT_CONNECTOR_URL?.trim()
  return cleanCloudServiceOrigin(configured, !packaged) ?? DEFAULT_CONNECTOR_ORIGIN
}
