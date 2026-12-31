import { getAppEnvironment } from '../../shared/app-lifecycle/app-environment'

export const ARTIFACT_CLOUD_UNCONFIGURED_ERROR =
  'Artifact sharing API is not configured for this build. Set CERUDEN_ARTIFACTS_API_URL to use a self-hosted server.'

function isPackaged(): boolean {
  try {
    return getAppEnvironment().isPackaged()
  } catch {
    return false
  }
}

export function resolveArtifactCloudApiUrl(
  override?: string,
  env: NodeJS.ProcessEnv = process.env,
  packaged = isPackaged()
): string {
  const candidate =
    override?.trim() ||
    env.CERUDEN_ARTIFACTS_API_URL?.trim() ||
    env.PERIENT_ARTIFACTS_API_URL?.trim()
  if (!candidate) {
    throw new Error(ARTIFACT_CLOUD_UNCONFIGURED_ERROR)
  }
  const url = new URL(candidate)
  const loopback = ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname)
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && loopback && !packaged)) {
    throw new Error('Artifact API URLs must use HTTPS; local development may use loopback HTTP.')
  }
  if (url.username || url.password || url.search || url.hash || url.pathname !== '/') {
    throw new Error('Artifact API URL must be an origin without credentials, paths, or parameters.')
  }
  return url.origin
}

export function allowsArtifactCloudAuthOverride(
  env: NodeJS.ProcessEnv = process.env,
  packaged = isPackaged()
): boolean {
  return env.NODE_ENV !== 'production' && !packaged
}
