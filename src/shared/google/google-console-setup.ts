// The Google Cloud steps an admin clicks through to make the team's Google app. Ceruden links each page
// already pointed at the project and reads only the page address to tick steps off; it never clicks.
import {
  GOOGLE_CHOICE_SERVICES,
  GOOGLE_SERVICE_INFO,
  googleChoices,
  type GoogleServiceChoice
} from './google-scopes'

export const GOOGLE_CONSOLE_ORIGIN = 'https://console.cloud.google.com'

/** `links`: Personal only; Google keeps Publish greyed until Branding has a home page, a privacy link and their domain. */
export type GoogleConsoleStep = 'project' | 'apis' | 'branding' | 'links' | 'publish' | 'client'

export type GooglePersonalAppLinks = {
  readonly homePage: string
  readonly privacyPolicy: string
  readonly authorizedDomain: string
}

const DEFAULT_GOOGLE_PERSONAL_APP_LINKS: GooglePersonalAppLinks = {
  homePage: 'https://github.com/eoinforker/ceruden',
  privacyPolicy: 'https://github.com/eoinforker/ceruden/blob/main/docs/PERIENT.md',
  authorizedDomain: 'github.com'
}

function cleanHttpsUrl(value: string | undefined): string | null {
  const trimmed = value?.trim()
  if (!trimmed) {
    return null
  }
  try {
    const parsed = new URL(trimmed)
    if (parsed.protocol !== 'https:' || parsed.username || parsed.password) {
      return null
    }
    return parsed.toString().replace(/\/$/, '')
  } catch {
    return null
  }
}

function cleanAuthorizedDomain(value: string | undefined): string | null {
  const trimmed = value?.trim().toLowerCase()
  if (!trimmed || /[\s/\\:@?#]/.test(trimmed)) {
    return null
  }
  try {
    const parsed = new URL(`https://${trimmed}`)
    return parsed.hostname || null
  } catch {
    return null
  }
}

/** Resolves personal Google OAuth branding links from optional CERUDEN_GOOGLE_APP_* env overrides. */
export function resolveGooglePersonalAppLinks(
  env?: Record<string, string | undefined>
): GooglePersonalAppLinks {
  const source = env ?? (typeof process !== 'undefined' ? process.env : undefined)
  const homePage = cleanHttpsUrl(
    source?.CERUDEN_GOOGLE_APP_HOME_URL || source?.PERIENT_GOOGLE_APP_HOME_URL
  )
  const privacyPolicy = cleanHttpsUrl(
    source?.CERUDEN_GOOGLE_APP_PRIVACY_URL || source?.PERIENT_GOOGLE_APP_PRIVACY_URL
  )
  const explicitDomain = cleanAuthorizedDomain(
    source?.CERUDEN_GOOGLE_APP_DOMAIN || source?.PERIENT_GOOGLE_APP_DOMAIN
  )
  if (!homePage && !privacyPolicy && !explicitDomain) {
    return DEFAULT_GOOGLE_PERSONAL_APP_LINKS
  }
  const resolvedHome = homePage ?? DEFAULT_GOOGLE_PERSONAL_APP_LINKS.homePage
  const resolvedPrivacy =
    privacyPolicy ??
    (homePage
      ? `${new URL(homePage).origin}/privacy`
      : DEFAULT_GOOGLE_PERSONAL_APP_LINKS.privacyPolicy)
  const resolvedDomain = explicitDomain ?? new URL(resolvedHome).hostname.replace(/^www\./, '')
  return {
    homePage: resolvedHome,
    privacyPolicy: resolvedPrivacy,
    authorizedDomain: resolvedDomain
  }
}

/** What a personal app's Branding page gets so Publish unlocks; Google doesn't check them before verification. */
export const GOOGLE_PERSONAL_APP_LINKS: GooglePersonalAppLinks = resolveGooglePersonalAppLinks()

/** The APIs to turn on for these choices; the People API (name lookup) always comes first. */
export function googleConsoleApiIds(choices: readonly GoogleServiceChoice[]): string[] {
  return [
    GOOGLE_SERVICE_INFO.contacts.api,
    ...googleChoices(choices).flatMap((choice) =>
      GOOGLE_CHOICE_SERVICES[choice].map((service) => GOOGLE_SERVICE_INFO[service].api)
    )
  ]
}

function consoleUrl(path: string, params: Record<string, string | undefined>): string {
  const url = new URL(path, GOOGLE_CONSOLE_ORIGIN)
  for (const [key, value] of Object.entries(params)) {
    if (value) {
      url.searchParams.set(key, value)
    }
  }
  return url.toString()
}

/** Where a console link points: the project once Ceruden has read its id. */
export type GoogleConsoleTarget = {
  projectId?: string
}

/** Opens a console page as `account`, in the browser that is signed in to several. */
export function withGoogleAccount(url: string, account: string | undefined): string {
  if (!account) {
    return url
  }
  const withAccount = new URL(url)
  withAccount.searchParams.set('authuser', account)
  return withAccount.toString()
}

/** One link that turns on only these APIs, in the project when Ceruden knows it. */
export function googleEnableApisUrl(
  choices: readonly GoogleServiceChoice[],
  target: GoogleConsoleTarget = {}
): string {
  return consoleUrl('/apis/enableflow', {
    apiid: googleConsoleApiIds(choices).join(','),
    project: target.projectId
  })
}

/** The page each step opens, pointed at the project once Ceruden has read its id. */
export function googleConsoleStepUrl(
  step: GoogleConsoleStep,
  options: { choices: readonly GoogleServiceChoice[] } & GoogleConsoleTarget
): string {
  const params = { project: options.projectId }
  switch (step) {
    case 'project':
      return consoleUrl('/projectcreate', {})
    case 'apis':
      return googleEnableApisUrl(options.choices, options)
    case 'branding':
      return consoleUrl('/auth/overview', params)
    case 'links':
      return consoleUrl('/auth/branding', params)
    case 'publish':
      return consoleUrl('/auth/audience', params)
    case 'client':
      return consoleUrl('/auth/clients/create', params)
  }
}

/** The file name Share with teammates saves. */
export function googleAppExportFileName(projectId: string | undefined): string {
  return `${projectId ?? 'team'}-google-app.ceruden.json`
}
