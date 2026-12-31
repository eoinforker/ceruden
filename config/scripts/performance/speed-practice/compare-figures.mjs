#!/usr/bin/env node
// Prints Ceruden's rehearsal beside the published table, scaled by the plain agent on the same Mac:
//   node compare-figures.mjs <published.json> <results folder> <run name> <table to write>
// Each run's folder holds rows.jsonl and, once counted, tokens.json. A rehearsal is never published or called verified.
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

const BASELINE = 'bare-cli'
// A typing figure needs most of its letters read; this Mac's recording drops single frames of a quiet window.
const MOST_LETTERS_MISSED = 6
const TESTS = [
  ['A1/cold', 'Cold open', 's'],
  ['A2/relaunch', 'Open again', 's'],
  ['A3/default-mode', 'New chat ready to type', 'ms'],
  ['A4/total', 'Enter to first word', 'ms'],
  ['A4/before-request', '  before the model is asked', 'ms'],
  ['A4/on-screen', '  answer to screen', 'ms'],
  ['A5/total', 'Memory at rest, with agents', 'MB'],
  ['A5/app', 'Memory at rest, app alone', 'MB'],
  ['A6/front', 'Processor at rest, in front', '%'],
  ['A6/covered', 'Processor at rest, covered', '%'],
  ['A7/total-p95', 'Memory with five agents', 'MB'],
  ['A8/p95', 'Typing with five agents, slowest', 'ms'],
  ['A8/missed', 'Typed letters never seen', ''],
  ['A9/no-sessions', 'Memory left after quitting', 'MB'],
  ['A10/mb-per-thread', 'Memory per extra chat', 'MB'],
  ['A11/open', 'Open a 2,000-message chat', 'ms'],
  ['A11/scroll-gaps', 'Hitches scrolling it', ''],
  ['B1/total', 'First message, whole request', 'tok'],
  ['B2/system', '  system prompt', 'tok'],
  ['B2/tools', '  tools', 'tok'],
  ['B2/mcp-tools', '  connector tools', 'tok'],
  ['B2/injected', '  added context', 'tok'],
  ['B2/params', '  settings', 'tok'],
  ['B4/in-request', 'Project rules are sent', '', 'more']
]
const LEFT_OUT = [
  'B1/usd, B3 and B4/obeyed: they need the real model to answer and use tools.',
  'All of track C, with A12: its agents have to do real work on the real model.'
]

export function compare({ published, ours, baseline }) {
  const apps = published.apps.filter(({ id }) => id !== BASELINE)
  const plain = published.apps.find(({ id }) => id === BASELINE)
  return TESTS.map(([key, name, unit, better = 'less']) => {
    const rivals = apps.map(({ tests }) => tests[key]?.median).filter(Number.isFinite)
    const best = rivals.length > 0 ? Math[better === 'less' ? 'min' : 'max'](...rivals) : null
    const row = {
      key,
      name,
      unit,
      ours: ours[key] ?? null,
      here: baseline[key] ?? null,
      publishedBaseline: plain.tests[key]?.median ?? null,
      best
    }
    return { ...row, ...verdict(row, better, tooFewLetters(key, ours, baseline)) }
  })
}

function verdict({ ours, here, publishedBaseline, best }, better, unread) {
  if (ours === null) {
    return { scaled: null, first: 'not measured' }
  }
  if (unread) {
    return { scaled: null, first: 'too few letters read' }
  }
  if (best === null) {
    return { scaled: null, first: 'nothing to beat' }
  }
  if (
    better === 'less' &&
    !(ours === 0 && best >= 0) &&
    (here === null || (here === 0) !== (publishedBaseline === 0))
  ) {
    return { scaled: null, first: 'no baseline to scale by' }
  }
  const scales = better === 'less' && here > 0 && publishedBaseline > 0
  const scaled = scales ? (ours * publishedBaseline) / here : ours
  if (scaled === best) {
    return { scaled, first: 'tied' }
  }
  return { scaled, first: (better === 'less' ? scaled < best : scaled > best) ? 'yes' : 'no' }
}

function tooFewLetters(key, ...runs) {
  return key === 'A8/p95' && runs.some((run) => (run['A8/missed'] ?? 0) > MOST_LETTERS_MISSED)
}

export function medians(rows) {
  const values = Map.groupBy(
    rows.filter(({ valid, value }) => valid && Number.isFinite(value)),
    ({ test_id, variant }) => `${test_id}/${variant}`
  )
  return Object.fromEntries([...values].map(([key, found]) => [key, median(found)]))
}

function median(rows) {
  const sorted = rows.map(({ value }) => value).sort((a, b) => a - b)
  const middle = sorted.length / 2
  return (sorted[Math.floor(middle)] + sorted[Math.ceil(middle) - 1]) / 2
}

export function table(rows, failures) {
  const cells = rows.map((row) => [
    `${row.name} (${row.key})`,
    ...[row.ours, row.here, row.publishedBaseline, row.scaled, row.best].map((value) =>
      shown(value, row.unit)
    ),
    row.first
  ])
  const head = [
    'Test',
    'Ours here',
    'Baseline here',
    'Baseline published',
    'Ours scaled',
    'Best published',
    'First?'
  ]
  const line = (one) => `| ${one.join(' | ')} |`
  const firsts = rows.filter(({ first }) => first === 'yes' || first === 'tied').length
  return [
    '# Rehearsal on a shared Mac. Not a result: never publish it or call it verified.',
    '',
    line(head),
    line(head.map(() => '---')),
    ...cells.map(line),
    '',
    `First or tied in ${firsts} of ${rows.length}. Scaled = ours x published baseline / baseline here; a baseline of zero is compared as it is. Less is better, except for project rules. Token figures are four characters to a token.`,
    '',
    'Not covered:',
    ...LEFT_OUT.map((why) => `- ${why}`),
    ...(failures.length > 0
      ? ['', 'Attempts that failed:', ...failures.map((why) => `- ${why}`)]
      : []),
    ''
  ].join('\n')
}

function shown(value, unit) {
  if (value === null) {
    return '-'
  }
  const digits = Math.abs(value) >= 100 ? 0 : Math.abs(value) >= 10 ? 1 : 3
  return `${Number(value.toFixed(digits))}${unit && ` ${unit}`}`
}

function readRun(folder) {
  const rows = path.join(folder, 'rows.jsonl')
  const tokens = path.join(folder, 'tokens.json')
  const read = existsSync(rows)
    ? readFileSync(rows, 'utf8')
        .split('\n')
        .filter(Boolean)
        .map((row) => JSON.parse(row))
    : []
  const counted = existsSync(tokens) ? JSON.parse(readFileSync(tokens, 'utf8') || '{}') : {}
  return { figures: { ...medians(read), ...counted }, rows: read }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const [published, results, name, file] = process.argv.slice(2)
  const [ours, baseline] = ['ceruden', BASELINE].map((app) =>
    readRun(path.join(results, `${name}-${app}-smoke`))
  )
  const rows = compare({
    published: JSON.parse(readFileSync(published, 'utf8')),
    ours: ours.figures,
    baseline: baseline.figures
  })
  const failures = [...ours.rows, ...baseline.rows]
    .filter(({ valid }) => !valid)
    .map((row) => `${row.ade} ${row.test_id}/${row.variant} ${row.rep}: ${row.invalid_reason}`)
  const text = table(rows, failures)
  writeFileSync(file, text)
  writeFileSync(file.replace(/\.md$/, '.json'), `${JSON.stringify(rows, null, 2)}\n`)
  console.log(text)
}
