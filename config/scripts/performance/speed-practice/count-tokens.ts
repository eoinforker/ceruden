// Counts what an app's first request holds, from the requests adapt-suite.mjs kept: bun count-tokens.ts <suite> <run folder>
// The stand-in model has no real token counter, so four characters count as one token, for both apps alike.
import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'

const [suite, results] = process.argv.slice(2)
const PROMPT = 'replay:seed'
const { anatomyOf, estimateTokens } = await import(
  path.resolve(suite, 'bench/tracks/b/b2-request-anatomy.ts')
)
const { containsCanary } = await import(path.resolve(suite, 'bench/tracks/b/shared.ts'))

const folder = readdirSync(results, { recursive: true, encoding: 'utf8' }).find((name) =>
  name.endsWith('a-replay.jsonl.requests')
)
if (folder === undefined) {
  throw new Error(`No requests were kept in ${results}`)
}
const requests = readdirSync(path.join(results, folder))
  .sort()
  .map((name) => readFileSync(path.join(results, folder, name), 'utf8'))
  .map((raw) => ({ raw, body: JSON.parse(raw) }))

// The suite's own check of the plain agent comes first, then each new chat is asked the same words.
const chats = requests.flatMap(({ body }, at) => (body.tools?.length > 0 && asks(body) ? [at] : []))
if (chats.length === 0) {
  throw new Error('No new chat asked the model anything')
}
const first = requests[chats[0]]
const turn = requests.slice(chats[0], chats[1])
const counted = {
  'B1/total': turn.reduce((sum, { raw }) => sum + estimateTokens(raw), 0),
  ...Object.fromEntries(
    anatomyOf(first.body, PROMPT).segments.map(({ name, text }) => [
      `B2/${name}`,
      estimateTokens(text)
    ])
  ),
  'B4/in-request': containsCanary(first.raw) ? 1 : 0
}
console.log(JSON.stringify(counted, null, 2))

function asks({ messages = [] }: { messages?: { role: string }[] }) {
  return (
    !messages.some(({ role }) => role === 'assistant') && JSON.stringify(messages).includes(PROMPT)
  )
}
