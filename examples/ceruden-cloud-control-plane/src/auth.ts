import { ledgerOf, maySubscribe, type Env } from './env'
import { errorResponse, readJsonBody, readRecord, readString } from './http'
import type { Account } from './ledger-rows'
import { renderExpiredPage, renderNotOpenPage, renderSignedInPage } from './pages'

const DESKTOP_LINK = 'ceruden://cloud/auth'

export function bearerToken(request: Request): string {
  return /^Bearer (cer_[0-9a-f]{56})$/.exec(request.headers.get('authorization') ?? '')?.[1] ?? ''
}

export async function authenticate(request: Request, env: Env): Promise<Account | null> {
  const token = bearerToken(request)
  return token ? ledgerOf(env).accountForToken(token) : null
}

export async function startGitHubSignIn(url: URL, env: Env): Promise<Response> {
  const desktopState = url.searchParams.get('state')?.trim() ?? ''
  if (!env.GITHUB_CLIENT_ID || !env.GITHUB_CLIENT_SECRET) {
    return errorResponse(503, 'not_open', 'Ceruden Cloud isn’t open yet.')
  }
  if (!/^[\w-]{16,64}$/.test(desktopState)) {
    return errorResponse(400, 'invalid_request', 'Start signing in from the Ceruden app.')
  }
  const state = await ledgerOf(env).createOAuthState(desktopState)
  if (!state) {
    return errorResponse(429, 'rate_limited', 'Too many sign-ins right now. Try again shortly.')
  }
  const target = new URL('https://github.com/login/oauth/authorize')
  target.searchParams.set('client_id', env.GITHUB_CLIENT_ID)
  target.searchParams.set('redirect_uri', `${env.APP_BASE_URL}/auth/github/callback`)
  target.searchParams.set('state', state)
  return Response.redirect(target.toString(), 302)
}

export async function finishGitHubSignIn(url: URL, env: Env): Promise<Response> {
  const code = url.searchParams.get('code') ?? ''
  const desktopState = await ledgerOf(env).consumeOAuthState(url.searchParams.get('state') ?? '')
  if (!code || desktopState === null) {
    return renderExpiredPage()
  }
  const exchange = await fetch('https://github.com/login/oauth/access_token', {
    method: 'POST',
    headers: { accept: 'application/json', 'content-type': 'application/json' },
    body: JSON.stringify({
      client_id: env.GITHUB_CLIENT_ID,
      client_secret: env.GITHUB_CLIENT_SECRET,
      code
    }),
    signal: AbortSignal.timeout(15_000)
  })
  const accessToken = readString(
    readRecord(await exchange.json().catch(() => null)),
    'access_token'
  )
  const profile = accessToken ? await readProfile(accessToken) : null
  if (!profile) {
    return errorResponse(502, 'github_failed', 'GitHub didn’t confirm who you are. Try again.')
  }
  const ledger = ledgerOf(env)
  const token = await ledger.signIn(profile.id, profile.handle)
  const account = await ledger.accountForToken(token)
  if (!account || account.plan) {
    return openApp(token, desktopState)
  }
  if (!(await maySubscribe(env, account))) {
    await ledger.signOut(token)
    return renderNotOpenPage(account.handle)
  }
  const link = await ledger.createCheckoutLink(token, desktopState)
  return link ? Response.redirect(`${env.APP_BASE_URL}/plans/${link}`, 302) : renderExpiredPage()
}

export function openApp(token: string, desktopState: string): Response {
  const link = new URL(DESKTOP_LINK)
  link.searchParams.set('t', token)
  link.searchParams.set('s', desktopState)
  return renderSignedInPage(link.toString())
}

async function readProfile(accessToken: string): Promise<{ id: string; handle: string } | null> {
  const response = await fetch('https://api.github.com/user', {
    headers: {
      authorization: `Bearer ${accessToken}`,
      accept: 'application/vnd.github+json',
      'user-agent': 'ceruden-cloud'
    },
    signal: AbortSignal.timeout(15_000)
  })
  const body = await readJsonBody(response)
  const handle = readString(body, 'login')
  return response.ok && typeof body.id === 'number' && handle
    ? { id: String(body.id), handle }
    : null
}
