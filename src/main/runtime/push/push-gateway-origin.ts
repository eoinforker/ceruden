import { cleanCloudServiceOrigin } from '../../../shared/network/cloud-service-url'

export function resolvePushGatewayOrigin(env: NodeJS.ProcessEnv, packaged: boolean): string {
  const configured = env.CERUDEN_PUSH_GATEWAY_URL?.trim() || env.PERIENT_PUSH_GATEWAY_URL?.trim()
  return cleanCloudServiceOrigin(configured, !packaged) ?? ''
}
