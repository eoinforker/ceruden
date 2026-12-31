// Adapted from can1357/oh-my-pi (MIT, see resources/licenses/oh-my-pi/LICENSE)
// and Ceruden design, hygiene, and open-weight runner modules.

import type { Dirent } from 'node:fs'
import * as fs from 'node:fs/promises'
import * as path from 'node:path'
import {
  atomicWritePrivateText,
  ensurePrivateDirectoryContained,
  readContainedFileText,
  sanitizeSarifFilename,
  serializedFileOp
} from './contained-fs'
import {
  LEGACY_SECURITY_DIRS,
  SAFE_SCAN_ID_RE,
  STORE_MAX_SCANS,
  MAX_SARIF_BYTES,
  SECURITY_DIR,
  SECURITY_DISCLAIMER,
  securityDir,
  type SarifImportResult,
  type SecurityFinding,
  type SecurityLoadOptions,
  type SecurityLoadResult
} from './contracts'
import { summarizeSecurityFindings } from './sarif-markdown'
import { parseSarifReport } from './sarif-parse'
import {
  buildNormalizedSarifDocument,
  deduplicateAndSortFindings,
  parseJsonSafe,
  parseOmpStoreFindings
} from './sarif-store-format'
import {
  isPathWithin,
  isPlainRecord,
  ownProp,
  resolveCanonical,
  scrubSecurityLine,
  toPosixRelative
} from './scrub-and-guards'

export async function importSarifToWorkspace(
  cwd: string,
  rawSarif: unknown,
  filename?: string
): Promise<SarifImportResult> {
  let parsed: unknown
  if (typeof rawSarif === 'string') {
    if (Buffer.byteLength(rawSarif, 'utf8') > MAX_SARIF_BYTES) {
      throw new Error(`SARIF payload exceeds maximum size of ${MAX_SARIF_BYTES} bytes`)
    }
    parsed = parseJsonSafe(rawSarif)
    if (parsed === undefined) {
      throw new Error('Invalid SARIF 2.1.0 report: malformed JSON')
    }
  } else {
    if (!isPlainRecord(rawSarif)) {
      throw new Error('Invalid SARIF 2.1.0 report: expected a JSON object')
    }
    let serializedInput: string
    try {
      serializedInput = JSON.stringify(rawSarif)
    } catch {
      throw new Error('Invalid SARIF 2.1.0 report: payload is not JSON-serializable')
    }
    if (Buffer.byteLength(serializedInput, 'utf8') > MAX_SARIF_BYTES) {
      throw new Error(`SARIF payload exceeds maximum size of ${MAX_SARIF_BYTES} bytes`)
    }
    parsed = parseJsonSafe(serializedInput)
  }

  const finalName = sanitizeSarifFilename(filename)
  const securityRoot = path.resolve(securityDir(cwd))
  const savedPath = path.resolve(securityRoot, finalName)
  if (!isPathWithin(savedPath, securityRoot) || savedPath === securityRoot) {
    throw new Error('Invalid SARIF filename: resolves outside .ceruden/security')
  }
  const relativePath = path.posix.join(SECURITY_DIR, finalName)

  const findings = parseSarifReport(parsed, relativePath)
  const normalizedDoc = buildNormalizedSarifDocument(findings)
  const outputText = `${JSON.stringify(normalizedDoc, null, 2)}\n`
  if (Buffer.byteLength(outputText, 'utf8') > MAX_SARIF_BYTES) {
    throw new Error(`Normalized SARIF payload exceeds maximum size of ${MAX_SARIF_BYTES} bytes`)
  }

  await serializedFileOp(savedPath, async () => {
    await ensurePrivateDirectoryContained(securityRoot, cwd)
    const canonicalSecurityRoot = await resolveCanonical(securityRoot)
    const canonicalParent = await resolveCanonical(path.dirname(savedPath))
    if (!isPathWithin(canonicalParent, canonicalSecurityRoot)) {
      throw new Error('Invalid SARIF filename: parent directory resolves outside .ceruden/security')
    }
    await atomicWritePrivateText(savedPath, outputText)
  })

  return {
    savedPath,
    relativePath,
    findingCount: findings.length,
    findings
  }
}

/**
 * Loads, scrubs, deduplicates, and sorts security findings from `.ceruden/security/` (and its earlier locations),
 * optional workspace-contained `extraFiles`, and an optional `oh-my-pi` security `storeDir`.
 */
export async function loadWorkspaceSecurityFindings(
  cwd: string,
  options?: SecurityLoadOptions
): Promise<SecurityLoadResult> {
  const resolvedCwd = path.resolve(cwd)
  const canonicalCwd = await resolveCanonical(resolvedCwd)
  const collected: SecurityFinding[] = []
  const loadedSources = new Set<string>()
  const seenRealFiles = new Set<string>()

  const ingestSarifFile = async (
    absPath: string,
    allowedRoot: string,
    sourceLabel: string,
    canonicalRoot: string
  ): Promise<boolean> => {
    const loaded = await readContainedFileText(absPath, allowedRoot, MAX_SARIF_BYTES, canonicalRoot)
    if (!loaded || seenRealFiles.has(loaded.realPath)) {
      return false
    }
    const parsed = parseJsonSafe(loaded.text)
    if (parsed === undefined) {
      return false
    }
    try {
      const items = parseSarifReport(parsed, sourceLabel)
      seenRealFiles.add(loaded.realPath)
      loadedSources.add(scrubSecurityLine(sourceLabel, 200) || sourceLabel)
      collected.push(...items)
      return true
    } catch {
      return false
    }
  }

  // 1. `*.sarif` and `*.sarif.json` in the workspace security folders
  for (const relDir of [SECURITY_DIR, ...LEGACY_SECURITY_DIRS]) {
    const secDir = path.join(resolvedCwd, relDir)
    const secStat = await fs.lstat(secDir).catch(() => null)
    if (secStat && !secStat.isSymbolicLink() && secStat.isDirectory()) {
      const realSecDir = await resolveCanonical(secDir)
      if (isPathWithin(realSecDir, canonicalCwd)) {
        const entries = await fs
          .readdir(secDir, { withFileTypes: true })
          .catch(() => [] as Dirent[])
        entries.sort((a, b) => a.name.localeCompare(b.name))
        for (const entry of entries) {
          if (!entry.isFile()) {
            continue
          }
          const lower = entry.name.toLowerCase()
          if (!lower.endsWith('.sarif') && !lower.endsWith('.sarif.json')) {
            continue
          }
          const abs = path.join(secDir, entry.name)
          const rel = path.posix.join(relDir, entry.name)
          await ingestSarifFile(abs, resolvedCwd, rel, canonicalCwd)
        }
      }
    }
  }

  // 2. Workspace-contained `extraFiles`
  if (options?.extraFiles) {
    for (const rawFile of options.extraFiles) {
      if (typeof rawFile !== 'string' || !rawFile.trim() || rawFile.includes('\0')) {
        continue
      }
      const abs = path.isAbsolute(rawFile)
        ? path.resolve(rawFile)
        : path.resolve(resolvedCwd, rawFile)
      const rel = toPosixRelative(resolvedCwd, abs)
      if (rel.startsWith('..')) {
        continue
      }
      await ingestSarifFile(abs, resolvedCwd, rel, canonicalCwd)
    }
  }

  // 3. Optional `oh-my-pi` security store (`index.json` + `scans/<id>/findings.json` or `results.sarif`)
  if (
    typeof options?.storeDir === 'string' &&
    options.storeDir.trim() &&
    !options.storeDir.includes('\0')
  ) {
    const resolvedStore = path.resolve(options.storeDir)
    const storeStat = await fs.stat(resolvedStore).catch(() => null)
    if (storeStat?.isDirectory()) {
      const canonicalStore = await resolveCanonical(resolvedStore)
      const indexFile = await readContainedFileText(
        path.join(resolvedStore, 'index.json'),
        resolvedStore,
        MAX_SARIF_BYTES,
        canonicalStore
      )
      const indexJson = indexFile ? parseJsonSafe(indexFile.text) : undefined
      const rawScanIds = isPlainRecord(indexJson) ? ownProp(indexJson, 'scanIds') : undefined
      if (Array.isArray(rawScanIds)) {
        const seenScans = new Set<string>()
        const scanIds: string[] = []
        for (const rawId of rawScanIds.toReversed()) {
          if (scanIds.length >= STORE_MAX_SCANS) {
            break
          }
          if (typeof rawId !== 'string' || !SAFE_SCAN_ID_RE.test(rawId) || rawId.includes('..')) {
            continue
          }
          if (seenScans.has(rawId)) {
            continue
          }
          seenScans.add(rawId)
          scanIds.push(rawId)
        }

        for (const scanId of scanIds) {
          const scanDir = path.resolve(resolvedStore, 'scans', scanId)
          if (!isPathWithin(scanDir, resolvedStore)) {
            continue
          }

          const findingsPath = path.join(scanDir, 'findings.json')
          const findingsSource = `security://scans/${scanId}/findings.json`
          const findingsLoaded = await readContainedFileText(
            findingsPath,
            resolvedStore,
            MAX_SARIF_BYTES,
            canonicalStore
          )
          let loadedFromFindingsJson = false
          if (findingsLoaded && !seenRealFiles.has(findingsLoaded.realPath)) {
            const parsed = parseJsonSafe(findingsLoaded.text)
            const items =
              parsed !== undefined ? parseOmpStoreFindings(parsed, findingsSource) : null
            if (items !== null) {
              seenRealFiles.add(findingsLoaded.realPath)
              loadedSources.add(findingsSource)
              collected.push(...items)
              loadedFromFindingsJson = true
            }
          }
          if (!loadedFromFindingsJson) {
            const sarifPath = path.join(scanDir, 'results.sarif')
            await ingestSarifFile(
              sarifPath,
              resolvedStore,
              `security://scans/${scanId}/results.sarif`,
              canonicalStore
            )
          }
        }
      }
    }
  }

  const findings = deduplicateAndSortFindings(collected)
  const summary = summarizeSecurityFindings(findings)
  const sources = [...loadedSources].sort()

  return {
    findings,
    summary,
    sources,
    disclaimer: SECURITY_DISCLAIMER
  }
}
