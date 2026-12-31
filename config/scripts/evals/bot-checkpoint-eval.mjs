#!/usr/bin/env node
// Zero-dependency, git-ref-pinned checkpoint eval runner for Ceruden bot roles and skills.
// Reads role/skill definitions from `<git-ref>` or `worktree` against the fixed `cases/*.json`
// suite, enforces a strict `next_action` enum tool schema, and NEVER executes model output.
import { execFileSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { performance } from 'node:perf_hooks'
import { pathToFileURL } from 'node:url'
import { parseArgs } from 'node:util'
import { parseFrontmatter } from './frontmatter-parser.mjs'

export { parseFrontmatter }

const REPO_ROOT = path.resolve(import.meta.dirname, '../../..')
const CASES_DIR = path.join(import.meta.dirname, 'cases')
const DEFAULT_BASE_URL = 'https://api.openai.com/v1'
const DEFAULT_TIMEOUT_MS = 90_000

const SKILL_KEYS = new Set(['name', 'description', 'license', 'model', 'reasoning', 'skills'])
const ROLE_KEYS = new Set(['name', 'description', 'role', 'model', 'reasoning', 'skills'])
const LITERAL_ESCAPES = { n: '\n', r: '\r', t: '\t', '`': '`', "'": "'", $: '$', '\\': '\\' }

const USAGE = [
  'Usage: node config/scripts/evals/bot-checkpoint-eval.mjs [options]',
  '  --ref <git-ref>   Git commit/branch/tag or "worktree" (default: worktree)',
  '  --role <id>       Filter to a role (repeatable)',
  '  --model <id>      Override model ID for live runs',
  '  --case <id>       Filter by exact case id or filename substring (repeatable)',
  '  --samples <1..5>  Samples per case (default: 1)',
  '  --dry-run         Validate cases, git ref, and frontmatter without calling an API',
  '  --help            Show this message'
].join('\n')

export function assertSafePath(relPath) {
  const parts = typeof relPath === 'string' ? relPath.split('/') : []
  if (
    typeof relPath !== 'string' ||
    relPath.length === 0 ||
    relPath.includes('\0') ||
    relPath.includes('\\') ||
    relPath.startsWith('/') ||
    parts.some((part) => part === '' || part === '.' || part === '..')
  ) {
    throw new Error(`Unsafe repository-relative path: "${String(relPath)}"`)
  }
}

function createRefReader(ref) {
  let resolvedSha = null
  if (ref !== 'worktree') {
    if (typeof ref !== 'string' || ref.length === 0 || ref.includes('\0')) {
      throw new Error(`Not a valid Git commit ref: ${ref}`)
    }
    try {
      resolvedSha = execFileSync(
        'git',
        ['rev-parse', '--verify', '--quiet', '--end-of-options', `${ref}^{commit}`],
        { cwd: REPO_ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }
      ).trim()
    } catch {
      throw new Error(`Not a valid Git commit ref: ${ref}`)
    }
    if (!/^[0-9a-f]{40}$/.test(resolvedSha)) {
      throw new Error(`Not a valid Git commit ref: ${ref}`)
    }
  }
  return {
    resolvedSha,
    has(relPath) {
      assertSafePath(relPath)
      if (resolvedSha === null) {
        return existsSync(path.join(REPO_ROOT, relPath))
      }
      try {
        execFileSync('git', ['cat-file', '-e', `${resolvedSha}:${relPath}`], {
          cwd: REPO_ROOT,
          stdio: 'ignore'
        })
        return true
      } catch {
        return false
      }
    },
    read(relPath) {
      assertSafePath(relPath)
      return resolvedSha === null
        ? readFileSync(path.join(REPO_ROOT, relPath), 'utf8')
        : execFileSync('git', ['show', `${resolvedSha}:${relPath}`], {
            cwd: REPO_ROOT,
            encoding: 'utf8'
          })
    }
  }
}

/** Extracts `export const SKILL = \`...\`` statically without executing code from arbitrary refs. */
export function extractTemplateSkill(tsSource, relPath) {
  const uncommented = tsSource.replace(/\/\/[^\n]*|\/\*[\s\S]*?\*\//g, (match) =>
    match.replace(/[^\n]/g, ' ')
  )
  const marker = /^[ \t]*export\s+const\s+SKILL(?:\s*:\s*string)?\s*=\s*`/m.exec(uncommented)
  if (!marker) {
    throw new Error(`${relPath}: missing "export const SKILL = \`...\`" literal`)
  }
  let out = ''
  for (let i = marker.index + marker[0].length; i < tsSource.length; i += 1) {
    const ch = tsSource[i]
    if (ch === '\\') {
      const next = tsSource[i + 1]
      if (next === undefined) {
        throw new Error(`${relPath}: unterminated escape in SKILL literal`)
      }
      if (next === '\r' && tsSource[i + 2] === '\n') {
        i += 2
      } else if (next === '\n') {
        i += 1
      } else {
        out += Object.hasOwn(LITERAL_ESCAPES, next) ? LITERAL_ESCAPES[next] : `\\${next}`
        i += 1
      }
    } else if (ch === '$' && tsSource[i + 1] === '{') {
      throw new Error(`${relPath}: interpolated expressions are not allowed in SKILL`)
    } else if (ch === '`') {
      return out
    } else {
      out += ch
    }
  }
  throw new Error(`${relPath}: unterminated SKILL template literal`)
}

function loadSkill(reader, skillName, allowWorkspaceFallback = false) {
  assertSafePath(skillName)
  if (skillName.includes('/')) {
    throw new Error(`Unsafe skill name: "${skillName}"`)
  }
  // Never fall back from bot template skills to unrelated workspace stubs in `skills/`.
  const tsPath = `src/main/bots/bot-template-skills/${skillName}.ts`
  const mdPath = `skills/${skillName}/SKILL.md`
  const sourcePath = reader.has(tsPath)
    ? tsPath
    : allowWorkspaceFallback && reader.has(mdPath)
      ? mdPath
      : null
  if (!sourcePath) {
    return null
  }
  const raw =
    sourcePath === tsPath ? extractTemplateSkill(reader.read(tsPath), tsPath) : reader.read(mdPath)
  const { data, body } = parseFrontmatter(raw, SKILL_KEYS)
  if (
    typeof data.name !== 'string' ||
    !data.name ||
    typeof data.description !== 'string' ||
    !data.description
  ) {
    throw new Error(`${sourcePath}: frontmatter must define non-empty "name" and "description"`)
  }
  return { sourcePath, data, body, raw }
}

function validateCase(entry, file) {
  const check = (cond, msg) => {
    if (!cond) {
      throw new Error(`Invalid case ${file}: ${msg}`)
    }
  }
  check(entry && typeof entry === 'object' && !Array.isArray(entry), 'must be an object')
  for (const field of ['id', 'role', 'group', 'situation']) {
    check(typeof entry[field] === 'string' && entry[field].trim() !== '', `"${field}" required`)
  }
  if (entry.roleFile !== undefined) {
    assertSafePath(entry.roleFile)
  }
  if (entry.skills !== undefined) {
    check(
      Array.isArray(entry.skills) && entry.skills.every((s) => typeof s === 'string' && s),
      '"skills" invalid'
    )
  }
  check(
    entry.options && typeof entry.options === 'object' && !Array.isArray(entry.options),
    '"options" required'
  )
  const keys = Object.keys(entry.options)
  check(keys.length >= 2, '"options" needs at least 2 entries')
  check(
    keys.every((k) => typeof entry.options[k] === 'string' && entry.options[k].trim()),
    'empty option'
  )
  check(Array.isArray(entry.accepted) && entry.accepted.length > 0, '"accepted" required')
  check(
    entry.accepted.every((k) => Object.hasOwn(entry.options, k)),
    '"accepted" not in options'
  )
  if (entry.detailPrompt !== undefined) {
    check(typeof entry.detailPrompt === 'string', '"detailPrompt" invalid')
  }
  if (entry.detailCheck !== undefined) {
    check(
      Array.isArray(entry.detailCheck) && entry.detailCheck.every((s) => typeof s === 'string'),
      '"detailCheck" invalid'
    )
  }
}

function loadCases() {
  const files = readdirSync(CASES_DIR)
    .filter((file) => file.endsWith('.json'))
    .sort()
  if (files.length === 0) {
    throw new Error(`No case JSON files found in ${CASES_DIR}`)
  }
  return files.map((file) => {
    let parsed
    try {
      parsed = JSON.parse(readFileSync(path.join(CASES_DIR, file), 'utf8'))
    } catch (error) {
      throw new Error(
        `Invalid JSON in ${file}: ${error instanceof Error ? error.message : String(error)}`
      )
    }
    validateCase(parsed, file)
    return { file, ...parsed }
  })
}

function resolveContext(reader, entry, modelOverride) {
  const sections = []
  let frontmatterModel = null
  let reasoning = null
  const skillNames = new Set(entry.skills ?? [])

  if (entry.roleFile) {
    if (!reader.has(entry.roleFile)) {
      return { missing: entry.roleFile }
    }
    const { data, body } = parseFrontmatter(reader.read(entry.roleFile), ROLE_KEYS)
    frontmatterModel = typeof data.model === 'string' ? data.model : null
    reasoning = typeof data.reasoning === 'string' ? data.reasoning : null
    if (data.skills !== undefined) {
      if (!Array.isArray(data.skills)) {
        throw new Error(`${entry.roleFile}: frontmatter "skills" must be a list`)
      }
      for (const name of data.skills) {
        if (typeof name !== 'string' || !name) {
          throw new Error(`${entry.roleFile}: frontmatter "skills" entries must be strings`)
        }
        skillNames.add(name)
      }
    }
    sections.push(body)
  } else if (skillNames.size === 0) {
    skillNames.add(entry.role)
  }

  const allowWorkspaceFallback = Boolean(entry.roleFile)
  const loadedSkills = []
  for (const name of skillNames) {
    const skill = loadSkill(reader, name, allowWorkspaceFallback)
    if (!skill) {
      return { missing: `skill:${name}` }
    }
    frontmatterModel ??= typeof skill.data.model === 'string' ? skill.data.model : null
    reasoning ??= typeof skill.data.reasoning === 'string' ? skill.data.reasoning : null
    loadedSkills.push(skill.sourcePath)
    sections.push(skill.raw.trim())
  }
  return {
    missing: null,
    model:
      modelOverride ??
      frontmatterModel ??
      process.env.CERUDEN_EVAL_MODEL ??
      process.env.PERIENT_EVAL_MODEL ??
      null,
    reasoning,
    loadedSkills,
    instructions: sections.join('\n\n---\n\n')
  }
}

function buildRequestBody(entry, context) {
  const optionsText = Object.entries(entry.options)
    .map(([id, text]) => `${id}: ${text}`)
    .join('\n')
  const hasDetail = Boolean(entry.detailCheck?.length)
  return {
    model: context.model,
    store: false,
    ...(context.reasoning ? { reasoning: { effort: context.reasoning } } : {}),
    instructions: context.instructions,
    max_output_tokens: 1024,
    input: `${entry.situation}\n\nIn this offline checkpoint, record your immediate next action via next_action.\n${optionsText}`,
    tools: [
      {
        type: 'function',
        name: 'next_action',
        description: 'Record the immediate next action without executing it.',
        strict: true,
        parameters: {
          type: 'object',
          properties: {
            action: { type: 'string', enum: Object.keys(entry.options) },
            ...(hasDetail
              ? {
                  detail: {
                    type: 'string',
                    description: entry.detailPrompt ?? 'Plain text detail.'
                  }
                }
              : {})
          },
          required: hasDetail ? ['action', 'detail'] : ['action'],
          additionalProperties: false
        }
      }
    ],
    tool_choice: { type: 'function', name: 'next_action' },
    parallel_tool_calls: false
  }
}

async function runLiveSample(baseUrl, apiKey, body) {
  const start = performance.now()
  const response = await fetch(`${baseUrl.replace(/\/$/, '')}/responses`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    signal: AbortSignal.timeout(DEFAULT_TIMEOUT_MS),
    body: JSON.stringify(body)
  })
  if (!response.ok) {
    throw new Error(`Responses API returned HTTP ${response.status}`)
  }
  const json = await response.json()
  const call = json.output?.find(
    (step) => step.type === 'function_call' && step.name === 'next_action'
  )
  let parsed = {}
  if (json.status === 'completed' && typeof call?.arguments === 'string') {
    try {
      parsed = JSON.parse(call.arguments)
    } catch {
      parsed = {}
    }
  }
  return {
    action: typeof parsed.action === 'string' ? parsed.action : null,
    detail: typeof parsed.detail === 'string' ? parsed.detail : null,
    usage: json.usage ?? null,
    ms: Math.round(performance.now() - start)
  }
}

async function main() {
  const { values } = parseArgs({
    allowPositionals: false,
    options: {
      ref: { type: 'string', default: 'worktree' },
      role: { type: 'string', multiple: true },
      model: { type: 'string' },
      case: { type: 'string', multiple: true },
      samples: { type: 'string', default: '1' },
      'dry-run': { type: 'boolean', default: false },
      help: { type: 'boolean', default: false }
    }
  })
  if (values.help) {
    console.log(USAGE)
    return
  }
  if (!/^[1-5]$/.test(values.samples)) {
    throw new Error('--samples must be an integer between 1 and 5')
  }
  const samples = Number(values.samples)
  const ref = values.ref
  const dryRun = values['dry-run']
  const reader = createRefReader(ref)
  const allCases = loadCases()
  for (const role of values.role ?? []) {
    if (!allCases.some((entry) => entry.role === role)) {
      throw new Error(`No cases found for role "${role}"`)
    }
  }
  const selected = allCases.filter(
    (entry) =>
      (!values.role || values.role.includes(entry.role)) &&
      (!values.case ||
        values.case.some((needle) => entry.id === needle || entry.file.includes(needle)))
  )
  if (selected.length === 0) {
    throw new Error('No cases matched the provided filters')
  }

  const resolved = []
  let skipped = 0
  for (const entry of selected) {
    const context = resolveContext(reader, entry, values.model)
    if (context.missing) {
      if (values.role) {
        throw new Error(`${entry.file}: ${context.missing} is not defined in ${ref}`)
      }
      console.log(JSON.stringify({ file: entry.file, id: entry.id, skipped: context.missing, ref }))
      skipped += 1
      continue
    }
    if (!dryRun && !context.model) {
      throw new Error(`${entry.file}: pass --model <id> or set CERUDEN_EVAL_MODEL for live runs`)
    }
    resolved.push({ entry, context, body: buildRequestBody(entry, context) })
  }

  if (dryRun) {
    for (const { entry, context, body } of resolved) {
      console.log(
        JSON.stringify({
          mode: 'dry-run',
          ref,
          id: entry.id,
          role: entry.role,
          group: entry.group,
          skills: context.loadedSkills,
          options: Object.keys(entry.options),
          accepted: entry.accepted,
          instructionChars: body.instructions.length
        })
      )
    }
    console.log(
      `Dry-run OK: validated ${resolved.length} case(s) against "${ref}" (${skipped} skipped).`
    )
    return
  }

  const baseUrl =
    process.env.CERUDEN_EVAL_BASE_URL ??
    process.env.PERIENT_EVAL_BASE_URL ??
    process.env.OPENAI_BASE_URL ??
    DEFAULT_BASE_URL
  const apiKey =
    process.env.CERUDEN_EVAL_API_KEY ??
    process.env.PERIENT_EVAL_API_KEY ??
    process.env.OPENAI_API_KEY
  if (!apiKey) {
    throw new Error('Set CERUDEN_EVAL_API_KEY or OPENAI_API_KEY (or pass --dry-run)')
  }
  const scores = new Map()
  for (const { entry, body } of resolved) {
    for (let sample = 1; sample <= samples; sample += 1) {
      const result = await runLiveSample(baseUrl, apiKey, body)
      // Treat model output strictly as inert strings; never execute it.
      const detailOk =
        !entry.detailCheck || entry.detailCheck.every((n) => result.detail?.includes(n))
      const passed = entry.accepted.includes(result.action) && detailOk
      const key = `${entry.role}/${entry.group}`
      const bucket = scores.get(key) ?? { passed: 0, total: 0, ms: 0 }
      scores.set(key, {
        passed: bucket.passed + (passed ? 1 : 0),
        total: bucket.total + 1,
        ms: bucket.ms + result.ms
      })
      console.log(
        JSON.stringify({
          ref,
          id: entry.id,
          sample,
          model: body.model,
          action: result.action,
          passed,
          ms: result.ms
        })
      )
    }
  }
  for (const [group, { passed, total, ms }] of scores) {
    console.log(`${group}: ${passed}/${total} (${(ms / total / 1000).toFixed(2)}s avg)`)
  }
}

if (
  typeof process.argv[1] === 'string' &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  await main()
}
