// Adapted from can1357/oh-my-pi (MIT, see resources/licenses/oh-my-pi/LICENSE)
// and Ceruden design, hygiene, and open-weight runner modules.

import * as path from 'node:path'
import { SKIPPED_BINARY_OR_LOCK_EXTS, SKIPPED_LOCK_FILENAMES } from './contracts'
import { joinPrefix } from './token-prefix'
import type { BrandIpCategory } from './contracts'

export type SecretRule = {
  readonly label: string
  readonly re: RegExp
}

const GH_ALL_PREFIXES = [
  joinPrefix('gh', 'p'),
  joinPrefix('gh', 'o'),
  joinPrefix('gh', 'u'),
  joinPrefix('gh', 's'),
  joinPrefix('gh', 'r')
].join('|')

export const SECRET_SCAN_RULES: readonly SecretRule[] = [
  { label: 'Private key (PEM)', re: /-----BEGIN (?:[A-Z0-9 ]+ )?PRIVATE KEY-----/ },
  {
    label: 'GitHub token',
    re: new RegExp(String.raw`\b(?:${GH_ALL_PREFIXES})_[A-Za-z0-9_]{12,}\b`)
  },
  {
    label: 'GitHub fine-grained PAT',
    re: new RegExp(String.raw`\b${joinPrefix('github_', 'pat_')}[A-Za-z0-9_]{16,}\b`)
  },
  {
    label: 'AWS access key ID',
    re: new RegExp(
      String.raw`\b(?:${joinPrefix('AK', 'IA')}|${joinPrefix('AS', 'IA')})[0-9A-Z]{16}\b`
    )
  },
  {
    label: 'Stripe live key',
    re: new RegExp(
      String.raw`\b(?:${joinPrefix('s', 'k')}|${joinPrefix('r', 'k')})_live_[A-Za-z0-9]{12,}\b`
    )
  },
  {
    label: 'Stripe webhook secret',
    re: new RegExp(String.raw`\b${joinPrefix('wh', 'sec_')}[A-Za-z0-9]{16,}\b`)
  },
  {
    label: 'Google API key',
    re: new RegExp(String.raw`\b${joinPrefix('AI', 'za')}[0-9A-Za-z_-]{30,}\b`)
  },
  {
    label: 'Slack token',
    re: new RegExp(String.raw`\b${joinPrefix('xo', 'x')}[baprs]-[A-Za-z0-9-]{10,}\b`)
  },
  {
    label: 'GitLab PAT',
    re: new RegExp(String.raw`\b${joinPrefix('gl', 'pat-')}[A-Za-z0-9_-]{16,}\b`)
  },
  {
    label: 'API key literal',
    re: new RegExp(String.raw`\b${joinPrefix('s', 'k-')}(?:proj-|ant-)?[A-Za-z0-9_-]{20,}\b`)
  },
  {
    label: 'npm access token',
    re: new RegExp(String.raw`\b${joinPrefix('np', 'm_')}[A-Za-z0-9]{20,}\b`)
  },
  {
    label: 'PyPI API token',
    re: new RegExp(String.raw`\b${joinPrefix('py', 'pi-')}[A-Za-z0-9_-]{20,}\b`)
  },
  {
    label: 'Hardcoded Bearer token',
    re: /\bBearer\s+(?!\$\{?|\{\{|<|\[|%|your[_-]|example|placeholder|token\b|redacted|xxx|test\b|dummy|fake|null\b|undefined\b)[A-Za-z0-9._~+/=-]{20,}/
  }
]

export const COPYLEFT_LICENSE_RE =
  /(?<![A-Za-z0-9-])(AGPL|GPL|LGPL)-\d+(?:\.\d+)*(?:-(?:only|or-later))?\+?(?![A-Za-z0-9-])/gi

export const TEST_PATH_RE =
  /(?:^|\/)(?:test|tests|__tests__|__mocks__|fixtures|__fixtures__)(?:\/|$)/i
export const TEST_FILE_RE = /\.(?:test|spec)\.[^/]+$/i

export const HEADER_CONFIG_CANDIDATES: readonly string[] = [
  'next.config.ts',
  'next.config.mts',
  'next.config.js',
  'next.config.mjs',
  'next.config.cjs',
  'vercel.json',
  'netlify.toml',
  '_headers',
  'public/_headers'
]

export const BASELINE_HEADERS: readonly {
  readonly id: string
  readonly label: string
  readonly re: RegExp
}[] = [
  { id: 'headers-csp', label: 'Content-Security-Policy', re: /\bcontent-security-policy\b/i },
  {
    id: 'headers-x-content-type-options',
    label: 'X-Content-Type-Options',
    re: /\bx-content-type-options\b/i
  },
  {
    id: 'headers-frame-protection',
    label: 'X-Frame-Options / frame-ancestors',
    re: /\b(?:x-frame-options|frame-ancestors)\b/i
  },
  { id: 'headers-referrer-policy', label: 'Referrer-Policy', re: /\breferrer-policy\b/i },
  { id: 'headers-hsts', label: 'Strict-Transport-Security', re: /\bstrict-transport-security\b/i }
]

export const CATEGORY_WEIGHTS: Record<BrandIpCategory, number> = {
  secrets: 3,
  headers: 2,
  licenses: 1.5,
  metadata: 1.5,
  'brand-tokens': 2
}

export const CATEGORY_TITLES: Record<BrandIpCategory, string> = {
  secrets: 'Secrets & Local State',
  licenses: 'Licenses & Governance',
  metadata: 'Metadata',
  headers: 'Security Headers',
  'brand-tokens': 'Brand Tokens'
}

export const CATEGORY_ORDER: readonly BrandIpCategory[] = [
  'secrets',
  'licenses',
  'metadata',
  'headers',
  'brand-tokens'
]

export function isTestPath(relPosix: string): boolean {
  return TEST_PATH_RE.test(relPosix) || TEST_FILE_RE.test(relPosix)
}

export function shouldSkipHygieneFile(fileName: string): boolean {
  const lower = fileName.toLowerCase()
  if (SKIPPED_LOCK_FILENAMES.has(lower)) {
    return true
  }
  const ext = path.extname(lower)
  if (ext && SKIPPED_BINARY_OR_LOCK_EXTS.has(ext)) {
    return true
  }
  return false
}

export function parseGitignorePatterns(text: string | null): string[] {
  if (!text) {
    return []
  }
  const patterns: string[] = []
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim()
    if (!trimmed || trimmed.startsWith('#') || trimmed.length > 512) {
      continue
    }
    patterns.push(trimmed)
    if (patterns.length >= 500) {
      break
    }
  }
  return patterns
}

function compileGitignoreGlob(glob: string, anchored: boolean): RegExp {
  const collapsed = glob.replace(/\*{3,}/g, '**')
  let out = anchored ? '^' : '(?:^|/)'
  let i = 0
  while (i < collapsed.length) {
    if (collapsed.startsWith('**/', i)) {
      out += '(?:[^/]+/)*'
      i += 3
    } else if (collapsed.startsWith('/**', i) && i + 3 === collapsed.length) {
      out += '(?:/.*)?'
      i += 3
    } else if (collapsed.startsWith('**', i)) {
      out += '.*'
      i += 2
    } else if (collapsed[i] === '*') {
      out += '[^/]*'
      i += 1
    } else if (collapsed[i] === '?') {
      out += '[^/]'
      i += 1
    } else {
      out += collapsed[i]!.replace(/[.+^${}()|[\]\\]/g, '\\$&')
      i += 1
    }
  }
  return new RegExp(`${out}$`)
}

export function gitignoreCoversTarget(
  patterns: readonly string[],
  targets: readonly string[]
): boolean {
  const rules = patterns
    .map((raw) => {
      const negated = raw.startsWith('!')
      const body = negated ? raw.slice(1) : raw
      const dirOnly = body.endsWith('/')
      const withoutTrailing = body.replace(/\/+$/, '').replace(/^\.\//, '')
      const anchored = withoutTrailing.includes('/')
      const pattern = withoutTrailing.replace(/^\/+/, '')
      if (!pattern) {
        return null
      }
      return { negated, dirOnly, re: compileGitignoreGlob(pattern, anchored) }
    })
    .filter((rule): rule is { negated: boolean; dirOnly: boolean; re: RegExp } => rule !== null)

  for (const rawTarget of targets) {
    const targetIsDir = rawTarget.endsWith('/')
    const cleanTarget = rawTarget.replace(/^\.\//, '').replace(/^\/+/, '').replace(/\/+$/, '')
    if (!cleanTarget) {
      continue
    }
    const parts = cleanTarget.split('/')
    let ignored = false
    for (const rule of rules) {
      let matched = false
      if (!rule.dirOnly || targetIsDir) {
        matched = rule.re.test(cleanTarget)
      }
      if (!matched && !rule.negated) {
        for (let i = 1; i < parts.length; i += 1) {
          if (rule.re.test(parts.slice(0, i).join('/'))) {
            matched = true
            break
          }
        }
      }
      if (matched) {
        ignored = !rule.negated
      }
    }
    if (ignored) {
      return true
    }
  }
  return false
}

export function stripConfigComments(text: string, fileName: string): string {
  const lower = fileName.toLowerCase()
  const stripHash = lower.endsWith('_headers') || lower.endsWith('.toml')
  const stripSlash = /\.(?:[cm]?js|[cm]?ts)$/.test(lower)
  if (!stripHash && !stripSlash) {
    return text
  }
  return text
    .split(/\r?\n/)
    .filter((line) => {
      const trimmed = line.trim()
      if (stripHash && trimmed.startsWith('#')) {
        return false
      }
      if (stripSlash && trimmed.startsWith('//')) {
        return false
      }
      return true
    })
    .join('\n')
}

export function getHtmlAttr(tag: string, attrName: string): string | undefined {
  const re = new RegExp(
    `\\b${attrName}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s"'=<>` + '`' + `]+))`,
    'i'
  )
  const match = re.exec(tag)
  return match ? (match[1] ?? match[2] ?? match[3] ?? '') : undefined
}
