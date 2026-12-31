#!/usr/bin/env node
// Prepares the throwaway copy of the suite for a rehearsal on a shared Mac: longer practice windows, a looser wait for
// quiet, and the first requests of each app kept, so their size can be counted.
import { readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'

const suite = process.argv[2]
const KEEP = `
let kept = 0;
function keepRequest(log: string | undefined, raw: string): void {
  if (log === undefined || kept >= 40) return;
  kept += 1;
  void Bun.write(\`\${log}.requests/\${String(kept).padStart(2, "0")}.json\`, raw);
}
`

change('bench/core/gates.ts', [['QUIET_LIMIT_CORES = 0.1;', 'QUIET_LIMIT_CORES = 1;']])
change('bench/run/smoke.ts', [
  ['a5SettleCapS: 20', 'a5SettleCapS: 100'],
  ['a5WindowS: 5', 'a5WindowS: 60'],
  ['a6WindowS: 5', 'a6WindowS: 30'],
  ['a6CoverS: 7', 'a6CoverS: 36'],
  ['a7WindowS: 20', 'a7WindowS: 60'],
  ['a8Probes: 10', 'a8Probes: 60'],
  ['a9WaitS: 5', 'a9WaitS: 30'],
  ['a10ExtraThreads: 3', 'a10ExtraThreads: 15'],
  ['a10WindowS: 5', 'a10WindowS: 30'],
  ['seedThreads: 2', 'seedThreads: 5']
])
const server = 'bench/replay/server.ts'
const note = '    keepControlBody(session?.name ?? null, sha, raw);\n'
change(server, [
  [note, `${note}    keepRequest(options.logPath, raw);\n`],
  ['\nexport function startReplayServer(', `${KEEP}\nexport function startReplayServer(`]
])

function change(file, pairs) {
  const where = path.join(suite, file)
  let text = readFileSync(where, 'utf8')
  for (const [before, after] of pairs) {
    if (text.includes(after)) {
      continue
    }
    if (text.split(before).length !== 2) {
      throw new Error(`${file} no longer has "${before.trim()}" once`)
    }
    text = text.replace(before, () => after)
  }
  writeFileSync(where, text)
}
