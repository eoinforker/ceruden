// Adapted from can1357/oh-my-pi (MIT, see resources/licenses/oh-my-pi/LICENSE)
// and Ceruden design, hygiene, and open-weight runner modules.

import * as path from 'node:path'

export const SECURITY_DIR = '.ceruden/security'
/** Still read: earlier versions saved reports here. */
export const LEGACY_SECURITY_DIRS = ['.perient/security', '.voveo/security'] as const
export const MAX_SARIF_BYTES = 2 * 1024 * 1024
export const MAX_SECURITY_FINDINGS = 500
export const SECURITY_DISCLAIMER =
  'Static findings only — review evidence in context. No automated scan can prove code is vulnerability-free.'

export const HYGIENE_MAX_FILES = 200
export const HYGIENE_MAX_FILE_BYTES = 256 * 1024
export const HYGIENE_MAX_HTML_FILES = 10
export const HYGIENE_MAX_SECRET_MATCHES = 50
export const STORE_MAX_SCANS = 100
export const PRIVATE_DIR_MODE = 0o700
export const PRIVATE_FILE_MODE = 0o600

export const SARIF_FILENAME_SLUG_RE = /^[a-z0-9][a-z0-9._-]{0,60}$/i
export const SAFE_SCAN_ID_RE = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,120}$/
export const FORBIDDEN_KEYS: ReadonlySet<string> = new Set([
  '__proto__',
  'constructor',
  'prototype'
])

export const HYGIENE_IGNORED_DIRS: ReadonlySet<string> = new Set([
  'node_modules',
  '.git',
  'dist',
  'build',
  '.next',
  'coverage',
  'target',
  '.perient',
  '.voveo'
])

export const SKIPPED_BINARY_OR_LOCK_EXTS: ReadonlySet<string> = new Set([
  '.png',
  '.jpg',
  '.jpeg',
  '.gif',
  '.webp',
  '.ico',
  '.bmp',
  '.tiff',
  '.avif',
  '.mp3',
  '.mp4',
  '.wav',
  '.ogg',
  '.webm',
  '.mov',
  '.woff',
  '.woff2',
  '.ttf',
  '.otf',
  '.eot',
  '.pdf',
  '.zip',
  '.tar',
  '.gz',
  '.bz2',
  '.xz',
  '.7z',
  '.rar',
  '.wasm',
  '.exe',
  '.dll',
  '.so',
  '.dylib',
  '.bin',
  '.dat',
  '.sqlite',
  '.db',
  '.lockb',
  '.lock',
  '.pyc',
  '.class',
  '.o',
  '.a'
])

export const SKIPPED_LOCK_FILENAMES: ReadonlySet<string> = new Set([
  'package-lock.json',
  'npm-shrinkwrap.json',
  'pnpm-lock.yaml',
  'yarn.lock',
  'bun.lock',
  'bun.lockb',
  'cargo.lock',
  'composer.lock',
  'gemfile.lock',
  'poetry.lock',
  'uv.lock'
])

export type SecuritySeverity = 'critical' | 'high' | 'medium' | 'low' | 'info'
export type SecurityConfidence = 'high' | 'medium' | 'low'
export type SecurityFindingStatus = 'confirmed' | 'hypothesis' | 'open'

export type SecurityFinding = {
  readonly id: string
  readonly ruleId: string
  readonly title: string
  readonly summary: string
  readonly severity: SecuritySeverity
  readonly securitySeverityScore?: number
  readonly confidence: SecurityConfidence
  readonly status: SecurityFindingStatus
  readonly file: string
  readonly startLine?: number
  readonly endLine?: number
  readonly remediation?: string
  readonly toolName?: string
  readonly toolVersion?: string
  readonly category?: string
  readonly tags: string[]
  readonly cwe: string[]
  readonly source: string
}

export type SecuritySummary = {
  readonly total: number
  readonly bySeverity: {
    readonly critical: number
    readonly high: number
    readonly medium: number
    readonly low: number
    readonly info: number
  }
  readonly byStatus: {
    readonly confirmed: number
    readonly hypothesis: number
    readonly open: number
  }
  readonly sources: string[]
}

export type SecurityLoadOptions = {
  readonly storeDir?: string
  readonly extraFiles?: readonly string[]
}

export type SecurityLoadResult = {
  readonly findings: SecurityFinding[]
  readonly summary: SecuritySummary
  readonly sources: string[]
  readonly disclaimer: string
}

export type SarifImportResult = {
  readonly savedPath: string
  readonly relativePath: string
  readonly findingCount: number
  readonly findings: SecurityFinding[]
}

export type BrandIpCategory = 'secrets' | 'licenses' | 'metadata' | 'headers' | 'brand-tokens'
export type BrandIpCheckStatus = 'pass' | 'warn' | 'fail'

export type BrandIpCheck = {
  readonly id: string
  readonly category: BrandIpCategory
  readonly label: string
  readonly status: BrandIpCheckStatus
  readonly detail: string
  readonly locations?: string[]
  readonly remediation?: string
}

export type BrandIpAuditOptions = {
  readonly includeTests?: boolean
  readonly maxFiles?: number
}

export type BrandIpDesignSignalsSummary = {
  readonly scannedFiles: number
  readonly cssTokenCount: number
  readonly rawHexDriftCount: number
  readonly baselineJuryComposite: number
}

export type BrandIpAuditResult = {
  readonly target: string
  readonly scannedFiles: number
  readonly truncated: boolean
  readonly score: number
  readonly checks: BrandIpCheck[]
  readonly counts: {
    readonly pass: number
    readonly warn: number
    readonly fail: number
  }
  readonly designSignals?: BrandIpDesignSignalsSummary
  readonly note?: string
}

export function securityDir(cwd: string): string {
  return path.join(cwd, '.ceruden', 'security')
}
