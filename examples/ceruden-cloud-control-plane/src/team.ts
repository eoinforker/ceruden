// The people a team's owner gives seats to. Anyone on the team gets in by signing in with GitHub.
import { ledgerOf, type Env } from './env'
import { errorResponse, jsonResponse, readJsonBody, readString } from './http'
import type { Account } from './ledger-rows'

const NO_TEAM = errorResponse.bind(
  null,
  403,
  'no_team',
  'Only the person who pays for a team can do that.'
)

export async function handleTeam(
  request: Request,
  path: string,
  account: Account,
  env: Env
): Promise<Response> {
  const ledger = ledgerOf(env)
  if (request.method === 'POST' && path === '/leave') {
    if (account.payerId !== account.id) {
      await ledger.removePerson(account.payerId, account.githubId)
    }
    return jsonResponse({ ok: true })
  }
  if (account.plan !== 'team' || account.payerId !== account.id) {
    return NO_TEAM()
  }
  if (request.method === 'GET' && path === '') {
    return jsonResponse({ seats: account.seats, people: await ledger.people(account.id) })
  }
  if (request.method === 'POST' && path === '/people') {
    return addPerson(readString(await readJsonBody(request), 'handle'), account, env)
  }
  const githubId = /^\/people\/(\d{1,20})$/.exec(path)?.[1]
  if (request.method === 'DELETE' && githubId) {
    await ledger.removePerson(account.id, githubId)
    return jsonResponse({ ok: true })
  }
  return errorResponse(404, 'not_found', 'Not found.')
}

async function addPerson(typed: string, account: Account, env: Env): Promise<Response> {
  const handle = typed.replace(/^@/, '')
  if (!/^[a-z\d][a-z\d-]{0,38}$/i.test(handle)) {
    return errorResponse(400, 'invalid_request', 'Type their GitHub username.')
  }
  if (!env.GITHUB_CLIENT_ID || !env.GITHUB_CLIENT_SECRET) {
    return errorResponse(503, 'not_open', 'Ceruden Cloud isn’t open yet.')
  }
  const response = await fetch(`https://api.github.com/users/${handle}`, {
    headers: {
      authorization: `Basic ${btoa(`${env.GITHUB_CLIENT_ID}:${env.GITHUB_CLIENT_SECRET}`)}`,
      accept: 'application/vnd.github+json',
      'user-agent': 'ceruden-cloud'
    },
    signal: AbortSignal.timeout(15_000)
  })
  const person = await readJsonBody(response)
  if (response.status === 404 || (response.ok && person.type !== 'User')) {
    return errorResponse(404, 'no_person', `No one on GitHub is called @${handle}.`)
  }
  if (!response.ok || typeof person.id !== 'number') {
    return errorResponse(502, 'github_failed', 'GitHub didn’t answer. Try again.')
  }
  // The seat goes to the GitHub account, not the name: names can be given up and taken by others.
  const added = await ledgerOf(env).addPerson(
    account.id,
    String(person.id),
    readString(person, 'login')
  )
  switch (added) {
    case 'self':
      return errorResponse(400, 'self', 'You already have a seat.')
    case 'no_seat':
      return errorResponse(409, 'no_seat', 'Every seat is taken. Add a seat first.')
    case 'ok':
      return jsonResponse({ ok: true })
  }
}
