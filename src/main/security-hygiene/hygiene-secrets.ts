// Adapted from can1357/oh-my-pi (MIT, see resources/licenses/oh-my-pi/LICENSE)
// and Ceruden design, hygiene, and open-weight runner modules.

import type { Stats } from 'node:fs'
import * as fs from 'node:fs/promises'
import * as path from 'node:path'
import { readContainedFileText } from './contained-fs'
import { HYGIENE_MAX_FILE_BYTES, HYGIENE_MAX_SECRET_MATCHES, type BrandIpCheck } from './contracts'
import {
  gitignoreCoversTarget,
  isTestPath,
  parseGitignorePatterns,
  SECRET_SCAN_RULES
} from './hygiene-constants'
import { summarizeSecretMatches } from './hygiene-discovery'
import { isPathWithin, toPosixRelative } from './scrub-and-guards'

const LOCAL_STATE_DIRS = ['.ceruden', '.perient', '.voveo'] as const
/** Exported as a SARIF rule id, so report history depends on it. */
const LOCAL_STATE_CHECK_ID = 'secrets-voveo-state'

export type SecretsAuditInput = {
  readonly resolvedCwd: string
  readonly canonicalCwd: string
  readonly files: readonly string[]
  readonly rootNamesLower: ReadonlyMap<string, string>
  readonly includeTests: boolean
}

export async function runSecretsHygieneChecks(input: SecretsAuditInput): Promise<BrandIpCheck[]> {
  const { resolvedCwd, canonicalCwd, files, rootNamesLower, includeTests } = input
  const checks: BrandIpCheck[] = []

  const gitignoreLoaded = await readContainedFileText(
    path.join(resolvedCwd, '.gitignore'),
    resolvedCwd,
    HYGIENE_MAX_FILE_BYTES,
    canonicalCwd
  )
  const gitignorePatterns = parseGitignorePatterns(gitignoreLoaded?.text ?? null)
  const dotenvIgnored = gitignoreCoversTarget(gitignorePatterns, ['.env'])
  const stateDirs = LOCAL_STATE_DIRS.map((dir) => ({
    dir,
    pairingIgnored: gitignoreCoversTarget(gitignorePatterns, [
      `${dir}/`,
      `${dir}/pairing.json`,
      `${dir}-pairing`
    ]),
    securityIgnored: gitignoreCoversTarget(gitignorePatterns, [`${dir}/`, `${dir}/security/`])
  }))

  const secretMatches: { location: string; label: string }[] = []
  const seenSecretLocations = new Set<string>()
  let totalSecretHits = 0
  let scannedForSecrets = 0
  let skippedTestFiles = 0

  for (const absFile of files) {
    const rel = toPosixRelative(resolvedCwd, absFile)
    const base = path.basename(absFile).toLowerCase()
    if (!includeTests && isTestPath(rel)) {
      skippedTestFiles += 1
      continue
    }
    if (
      (base === '.env' || base === '.env.local') &&
      gitignoreCoversTarget(gitignorePatterns, [rel])
    ) {
      continue
    }
    let stat: Stats
    try {
      stat = await fs.lstat(absFile)
      if (stat.isSymbolicLink()) {
        const realFile = await fs.realpath(absFile)
        if (!isPathWithin(realFile, canonicalCwd)) {
          continue
        }
        stat = await fs.stat(realFile)
      }
    } catch {
      continue
    }
    if (!stat.isFile() || stat.size > HYGIENE_MAX_FILE_BYTES) {
      continue
    }

    let buf: Buffer
    try {
      buf = await fs.readFile(absFile)
    } catch {
      continue
    }
    if (buf.byteLength > HYGIENE_MAX_FILE_BYTES || buf.subarray(0, 4096).includes(0)) {
      continue
    }

    scannedForSecrets += 1
    const lines = buf.toString('utf8').split(/\r?\n/)
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i]!
      for (const rule of SECRET_SCAN_RULES) {
        if (!rule.re.test(line)) {
          continue
        }
        const location = `${rel}:${i + 1}`
        const key = `${location}\0${rule.label}`
        if (seenSecretLocations.has(key)) {
          continue
        }
        seenSecretLocations.add(key)
        totalSecretHits += 1
        if (secretMatches.length < HYGIENE_MAX_SECRET_MATCHES) {
          secretMatches.push({ location, label: rule.label })
        }
      }
    }
  }

  const skippedNote =
    skippedTestFiles > 0 ? ` (${skippedTestFiles} test/fixture files skipped)` : ''
  if (totalSecretHits > 0) {
    checks.push({
      id: 'secrets-literals',
      category: 'secrets',
      label: 'Hardcoded credentials',
      status: 'fail',
      detail: `Found ${totalSecretHits} likely credential pattern${totalSecretHits === 1 ? '' : 's'} across ${scannedForSecrets} scanned files: ${summarizeSecretMatches(secretMatches)}.`,
      locations: secretMatches.map((match) => `${match.location} (${match.label})`),
      remediation:
        'Remove literal credentials from tracked files, rotate any exposed values, and load via environment or a secret store.'
    })
  } else {
    checks.push({
      id: 'secrets-literals',
      category: 'secrets',
      label: 'Hardcoded credentials',
      status: 'pass',
      detail: `No likely credential patterns detected in ${scannedForSecrets} scanned files${skippedNote}.`
    })
  }

  const dotenvExists = rootNamesLower.has('.env')
  if (dotenvExists && !dotenvIgnored) {
    checks.push({
      id: 'secrets-dotenv',
      category: 'secrets',
      label: '.env ignore protection',
      status: 'fail',
      detail: '.env exists at workspace root and is not ignored by .gitignore.',
      locations: ['.env'],
      remediation:
        'Add `.env` and `.env.local` to `.gitignore` and commit only a sanitized `.env.example`.'
    })
  } else if (dotenvExists) {
    checks.push({
      id: 'secrets-dotenv',
      category: 'secrets',
      label: '.env ignore protection',
      status: 'pass',
      detail: '.env exists at workspace root and is ignored by .gitignore.'
    })
  } else {
    checks.push({
      id: 'secrets-dotenv',
      category: 'secrets',
      label: '.env ignore protection',
      status: 'pass',
      detail: dotenvIgnored
        ? 'No .env file found; .gitignore already ignores .env.'
        : 'No .env file found at workspace root.'
    })
  }

  const pairingSpecs = LOCAL_STATE_DIRS.flatMap((dir) => [
    { rel: `${dir}/pairing.json`, targets: [`${dir}/`, `${dir}/pairing.json`] },
    { rel: `${dir}-pairing`, targets: [`${dir}-pairing`] }
  ])

  const pairingReasons: string[] = []
  const pairingLocations: string[] = []
  for (const { rel, targets } of pairingSpecs) {
    const stat = await fs.lstat(path.join(resolvedCwd, rel)).catch(() => null)
    if (!stat || stat.isSymbolicLink() || !stat.isFile()) {
      continue
    }
    const ignored = gitignoreCoversTarget(gitignorePatterns, targets)
    const broadPerms = process.platform !== 'win32' && (stat.mode & 0o077) !== 0
    if (!ignored) {
      pairingReasons.push(`${rel} is not ignored by .gitignore`)
    }
    if (broadPerms) {
      pairingReasons.push(`${rel} is readable by group/other (expected 0600)`)
    }
    if (!ignored || broadPerms) {
      pairingLocations.push(rel)
    }
  }

  const unignoredSecDirs: string[] = []
  for (const { dir, securityIgnored } of stateDirs) {
    const rel = `${dir}/security`
    const stat = await fs.lstat(path.join(resolvedCwd, rel)).catch(() => null)
    if (stat && !stat.isSymbolicLink() && stat.isDirectory() && !securityIgnored) {
      unignoredSecDirs.push(rel)
    }
  }

  const stateLabel = 'Ceruden local security state'
  const localStateIgnored = stateDirs.some(
    ({ pairingIgnored, securityIgnored }) => pairingIgnored && securityIgnored
  )
  if (pairingReasons.length > 0) {
    checks.push({
      id: LOCAL_STATE_CHECK_ID,
      category: 'secrets',
      label: stateLabel,
      status: 'fail',
      detail: `${pairingReasons.join('; ')}.`,
      locations: pairingLocations,
      remediation:
        'Add the listed files to `.gitignore` and restrict pairing file permissions to `0600`.'
    })
  } else if (unignoredSecDirs.length > 0) {
    checks.push({
      id: LOCAL_STATE_CHECK_ID,
      category: 'secrets',
      label: stateLabel,
      status: 'warn',
      detail: `${unignoredSecDirs.map((d) => `${d}/`).join(', ')} exists and is not ignored by .gitignore.`,
      locations: unignoredSecDirs,
      remediation:
        'Add the listed folders to `.gitignore` unless you intend to commit normalized SARIF reports.'
    })
  } else if (localStateIgnored) {
    checks.push({
      id: LOCAL_STATE_CHECK_ID,
      category: 'secrets',
      label: stateLabel,
      status: 'pass',
      detail: 'Local pairing and security state paths are covered by .gitignore.'
    })
  } else {
    checks.push({
      id: LOCAL_STATE_CHECK_ID,
      category: 'secrets',
      label: stateLabel,
      status: 'warn',
      detail:
        '.gitignore does not yet ignore .ceruden/ pairing/security state (none exists on disk yet).',
      remediation:
        'Add `.ceruden-pairing`, `.ceruden/pairing.json`, and `.ceruden/security/` to `.gitignore`.'
    })
  }

  return checks
}
