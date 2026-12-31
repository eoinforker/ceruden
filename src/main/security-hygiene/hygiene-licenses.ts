// Adapted from can1357/oh-my-pi (MIT, see resources/licenses/oh-my-pi/LICENSE)
// and Ceruden design, hygiene, and open-weight runner modules.

import * as path from 'node:path'
import { readContainedFileText } from './contained-fs'
import { HYGIENE_MAX_FILE_BYTES, type BrandIpCheck, type BrandIpCheckStatus } from './contracts'
import { COPYLEFT_LICENSE_RE } from './hygiene-constants'
import { parseJsonSafe } from './sarif-store-format'
import { isPlainRecord, ownProp, ownString, scrubSecurityLine } from './scrub-and-guards'

export type CopyleftLicenseFamily = 'AGPL' | 'GPL' | 'LGPL'
export type CopyleftLicenseMatch = {
  readonly id: string
  readonly family: CopyleftLicenseFamily
  readonly strength: 'strong' | 'weak'
}

function stripOuterParens(expression: string): string {
  let current = expression.trim()
  while (current.startsWith('(') && current.endsWith(')')) {
    let depth = 0
    let wrapsAll = true
    for (let i = 0; i < current.length; i += 1) {
      if (current[i] === '(') {
        depth += 1
      } else if (current[i] === ')') {
        depth -= 1
        if (depth === 0 && i < current.length - 1) {
          wrapsAll = false
          break
        }
      }
    }
    if (!wrapsAll || depth !== 0) {
      break
    }
    current = current.slice(1, -1).trim()
  }
  return current
}

function splitTopLevelSpdxOr(expression: string): string[] {
  const inner = stripOuterParens(expression)
  const branches: string[] = []
  let depth = 0
  let start = 0
  for (let i = 0; i < inner.length; i += 1) {
    const ch = inner[i]
    if (ch === '(') {
      depth += 1
    } else if (ch === ')') {
      depth = Math.max(0, depth - 1)
    } else if (depth === 0 && /\s/.test(ch!) && /^\s+OR(?=\s|\()/i.test(inner.slice(i))) {
      const match = /^\s+OR(?=\s|\()/i.exec(inner.slice(i))!
      branches.push(inner.slice(start, i).trim())
      i += match[0].length - 1
      start = i + 1
    }
  }
  branches.push(inner.slice(start).trim())
  return branches.filter(Boolean)
}

export function findCopyleftLicenseMatches(expression: string): CopyleftLicenseMatch[] {
  const matches: CopyleftLicenseMatch[] = []
  const seen = new Set<string>()
  COPYLEFT_LICENSE_RE.lastIndex = 0
  for (const hit of expression.matchAll(COPYLEFT_LICENSE_RE)) {
    const id = hit[0]
    const key = id.toLowerCase()
    if (seen.has(key)) {
      continue
    }
    seen.add(key)
    const family = hit[1]!.toUpperCase() as CopyleftLicenseFamily
    matches.push({ id, family, strength: family === 'LGPL' ? 'weak' : 'strong' })
  }
  return matches
}

function buildCopyleftLicenseCheck(rawLicense: string, licenseVal?: string): BrandIpCheck {
  const branches = splitTopLevelSpdxOr(rawLicense)
  const allMatches = findCopyleftLicenseMatches(rawLicense)
  if (allMatches.length === 0) {
    return {
      id: 'licenses-copyleft',
      category: 'licenses',
      label: 'Copyleft license check',
      status: 'pass',
      detail: `package.json license "${licenseVal || '[redacted]'}" contains no flagged copyleft SPDX identifiers.`,
      locations: ['package.json']
    }
  }
  const hasPermissiveOrBranch =
    branches.length > 1 &&
    branches.some((branch) => findCopyleftLicenseMatches(branch).length === 0)
  const strongIds = allMatches.filter((m) => m.strength === 'strong').map((m) => m.id)
  const weakIds = allMatches.filter((m) => m.strength === 'weak').map((m) => m.id)
  const listed = allMatches.map((m) => m.id).join(', ')
  if (hasPermissiveOrBranch) {
    return {
      id: 'licenses-copyleft',
      category: 'licenses',
      label: 'Copyleft license check',
      status: 'warn',
      detail: `package.json declares a dual/disjunctive license containing copyleft (${listed}).`,
      locations: ['package.json'],
      remediation: 'Confirm a permissive OR branch is elected and documented before redistribution.'
    }
  }
  const allBranchesStrong = branches.every((branch) =>
    findCopyleftLicenseMatches(branch).some((m) => m.strength === 'strong')
  )
  if (strongIds.length > 0 && allBranchesStrong) {
    return {
      id: 'licenses-copyleft',
      category: 'licenses',
      label: 'Copyleft license check',
      status: 'fail',
      detail: `package.json declares strong copyleft license(s): ${strongIds.join(', ')}.`,
      locations: ['package.json'],
      remediation:
        'Remove or isolate AGPL/GPL-licensed code before distributing under a permissive license.'
    }
  }
  return {
    id: 'licenses-copyleft',
    category: 'licenses',
    label: 'Copyleft license check',
    status: 'warn',
    detail: `package.json declares weak copyleft license(s): ${weakIds.join(', ')}.`,
    locations: ['package.json'],
    remediation: 'Verify LGPL dynamic-linking, notice, and relinking obligations are satisfied.'
  }
}

export async function runLicenseHygieneChecks(
  resolvedCwd: string,
  canonicalCwd: string,
  rootNamesLower: ReadonlyMap<string, string>
): Promise<BrandIpCheck[]> {
  const checks: BrandIpCheck[] = []
  const pkgLoaded = await readContainedFileText(
    path.join(resolvedCwd, 'package.json'),
    resolvedCwd,
    HYGIENE_MAX_FILE_BYTES,
    canonicalCwd
  )
  const pkgJson = pkgLoaded ? parseJsonSafe(pkgLoaded.text) : undefined
  const pkgRecord = isPlainRecord(pkgJson) ? pkgJson : undefined
  const pkgIsPrivate = pkgRecord ? ownProp(pkgRecord, 'private') === true : false

  const licenseFile =
    rootNamesLower.get('license') ??
    rootNamesLower.get('license.md') ??
    rootNamesLower.get('license.txt')
  checks.push(
    licenseFile
      ? {
          id: 'licenses-file',
          category: 'licenses',
          label: 'Root LICENSE file',
          status: 'pass',
          detail: `Found ${licenseFile} at workspace root.`,
          locations: [licenseFile]
        }
      : {
          id: 'licenses-file',
          category: 'licenses',
          label: 'Root LICENSE file',
          status: 'warn',
          detail: pkgIsPrivate
            ? 'No LICENSE file found at workspace root (package.json is marked private).'
            : 'No LICENSE, LICENSE.md, or LICENSE.txt found at workspace root.',
          remediation: 'Add an explicit LICENSE file stating usage and redistribution terms.'
        }
  )

  const thirdPartyFile = [...rootNamesLower.entries()].find(([lower]) =>
    lower.startsWith('third-party-notices')
  )?.[1]
  checks.push(
    thirdPartyFile
      ? {
          id: 'licenses-third-party',
          category: 'licenses',
          label: 'Third-party notices',
          status: 'pass',
          detail: `Found ${thirdPartyFile} at workspace root.`,
          locations: [thirdPartyFile]
        }
      : {
          id: 'licenses-third-party',
          category: 'licenses',
          label: 'Third-party notices',
          status: 'warn',
          detail: 'No THIRD-PARTY-NOTICES* file found at workspace root.',
          remediation:
            'Include THIRD-PARTY-NOTICES when bundling or redistributing third-party dependencies.'
        }
  )

  const rootSecurityMd = rootNamesLower.get('security.md')
  const ghSecurityMd = await readContainedFileText(
    path.join(resolvedCwd, '.github', 'SECURITY.md'),
    resolvedCwd,
    HYGIENE_MAX_FILE_BYTES,
    canonicalCwd
  )
  const securityMdLoc = rootSecurityMd ?? (ghSecurityMd ? '.github/SECURITY.md' : undefined)
  checks.push(
    securityMdLoc
      ? {
          id: 'licenses-security-md',
          category: 'licenses',
          label: 'SECURITY.md policy',
          status: 'pass',
          detail: `Found ${securityMdLoc}.`,
          locations: [securityMdLoc]
        }
      : {
          id: 'licenses-security-md',
          category: 'licenses',
          label: 'SECURITY.md policy',
          status: 'warn',
          detail: 'No SECURITY.md vulnerability disclosure policy found.',
          remediation:
            'Add a SECURITY.md file describing supported versions and how to report security issues.'
        }
  )

  if (pkgLoaded) {
    if (!pkgRecord) {
      checks.push({
        id: 'licenses-package-json',
        category: 'licenses',
        label: 'package.json IP metadata',
        status: 'warn',
        detail: 'package.json could not be parsed as a JSON object.',
        locations: ['package.json']
      })
    } else {
      const rawLicense = ownString(pkgRecord, 'license')?.trim()
      const licenseVal = rawLicense ? scrubSecurityLine(rawLicense, 80) : undefined
      const hasPrivate = typeof ownProp(pkgRecord, 'private') === 'boolean'
      const authorVal = ownProp(pkgRecord, 'author')
      const hasAuthor =
        (typeof authorVal === 'string' && authorVal.trim().length > 0) ||
        (isPlainRecord(authorVal) && Boolean(ownString(authorVal, 'name')?.trim()))
      const hasLicense = Boolean(rawLicense)
      const present: string[] = []
      const missing: string[] = []
      if (hasLicense) {
        present.push(`license="${licenseVal || '[redacted]'}"`)
      } else {
        missing.push('license')
      }
      if (hasPrivate) {
        present.push(`private=${String(pkgIsPrivate)}`)
      } else {
        missing.push('private')
      }
      if (hasAuthor) {
        present.push('author')
      } else {
        missing.push('author')
      }

      const ok = (hasLicense || pkgIsPrivate) && hasAuthor
      const status: BrandIpCheckStatus = ok
        ? 'pass'
        : !hasLicense && !hasPrivate && !hasAuthor
          ? 'fail'
          : 'warn'
      checks.push({
        id: 'licenses-package-json',
        category: 'licenses',
        label: 'package.json IP metadata',
        status,
        detail:
          missing.length === 0
            ? `package.json sets ${present.join(', ')}.`
            : `package.json ${present.length > 0 ? `sets ${present.join(', ')}; ` : ''}missing ${missing.join(', ')}.`,
        locations: ['package.json'],
        ...(status !== 'pass'
          ? { remediation: 'Declare `license` (or `private: true`) and `author` in package.json.' }
          : {})
      })
      if (rawLicense) {
        checks.push(buildCopyleftLicenseCheck(rawLicense, licenseVal))
      }
    }
  }

  return checks
}
