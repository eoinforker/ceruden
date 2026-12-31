// Runs every five minutes, so nobody's hours, or our money, go on a computer with nothing to do.
import { callBoat, isOffState, OWNER_LABEL, readList, REQUEST_LABEL } from './boat'
import { NO_LOGINS_ON_WAKE } from './computers'
import { ledgerOf, type Env } from './env'
import { readJsonBody, readRecord, readString } from './http'

const REFRESH_SECONDS = 120
const BOAT_CONCURRENCY = 5

/** Busy means a terminal was used, files changed, or the processor worked in the last half hour. */
export const ACTIVITY_CHECK = `
recent() { [ -n "$(find "$@" -mmin -30 -print -quit 2>/dev/null)" ]; }
if recent /dev/pts -type c -name '[0-9]*' ||
  awk '{ exit !($3 > 0.5) }' /proc/loadavg ||
  recent "$HOME" -xdev -path "$HOME/.ceruden*" -prune -o -type f; then
  echo busy
else
  echo idle
fi`

async function runBounded<T>(items: T[], work: (item: T) => Promise<void>): Promise<void> {
  let index = 0
  const worker = async (): Promise<void> => {
    while (index < items.length) {
      const item = items[index++]
      try {
        await work(item)
      } catch {
        // One machine failing must never abort upkeep for the rest.
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(BOAT_CONCURRENCY, items.length) }, worker))
}

export async function keepUp(env: Env): Promise<void> {
  if (!env.BOAT_API_KEY) {
    return
  }
  await reconcileComputers(env)
  const { toCheck, toRefresh } = await ledgerOf(env).upkeep()
  await runBounded(toCheck, (computer) => sleepOrExtend(env, computer))
  await runBounded(toRefresh, (id) => refreshDisk(env, id))
}

async function refreshDisk(env: Env, id: string): Promise<void> {
  const response = await callBoat(env, `/sandboxes/${id}/resume`, 'POST', {
    ttlSeconds: REFRESH_SECONDS,
    ...NO_LOGINS_ON_WAKE
  })
  if (response.ok) {
    await ledgerOf(env).markRefreshed(id)
  } else if (response.status === 404) {
    await ledgerOf(env).remove(id)
  }
}

async function sleepOrExtend(
  env: Env,
  computer: { id: string; userId: string; changedAt: number; needsTime: boolean }
): Promise<void> {
  const { id, userId, changedAt, needsTime } = computer
  const response = await callBoat(env, `/sandboxes/${id}/commands`, 'POST', {
    command: ACTIVITY_CHECK,
    timeoutSeconds: 60
  })
  const answer = response.ok ? readString(await readJsonBody(response), 'stdout').trim() : ''
  // No clear answer keeps it on: the hours set aside still run out.
  if (answer === 'idle') {
    if (await ledgerOf(env).sleepUnlessChanged(id, changedAt)) {
      await callBoat(env, `/sandboxes/${id}/stop`, 'POST', { exact: true })
    }
    return
  }
  if (needsTime) {
    const more = await ledgerOf(env).reserveOn(userId, id, null)
    if (more.ok) {
      await callBoat(env, `/sandboxes/${id}`, 'PATCH', { ttlSeconds: more.ttlSeconds })
    }
  }
}

/** Settles hours and stops whatever should no longer be on. */
async function reconcileComputers(env: Env): Promise<void> {
  const seen: { id: string; userId: string; requestKey: string; isOn: boolean }[] = []
  const seenAt = Date.now()
  let cursor = ''
  do {
    const query = new URLSearchParams({ limit: '200', ...(cursor ? { cursor } : {}) })
    const response = await callBoat(env, `/sandboxes?${query}`)
    if (!response.ok) {
      throw new Error(`Boat list failed with ${response.status}`)
    }
    const body = await readJsonBody(response)
    for (const sandbox of readList(body.sandboxes)) {
      const labels = readRecord(sandbox.labels)
      const userId = readString(labels, OWNER_LABEL)
      if (userId) {
        seen.push({
          id: readString(sandbox, 'id'),
          userId,
          requestKey: readString(labels, REQUEST_LABEL),
          isOn: !isOffState(readString(sandbox, 'state'))
        })
      }
    }
    cursor = readString(readRecord(body.pageInfo), 'nextCursor')
  } while (cursor)
  const toStop = await ledgerOf(env).reconcile(seen, seenAt)
  await runBounded(toStop, async (id) => {
    await callBoat(env, `/sandboxes/${id}/stop`, 'POST', { exact: true })
  })
}
