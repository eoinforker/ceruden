// Adapted from can1357/oh-my-pi (MIT, see resources/licenses/oh-my-pi/LICENSE)
// and Ceruden design, hygiene, and open-weight runner modules.

import type { Dirent } from 'node:fs'
import * as fs from 'node:fs/promises'
import * as path from 'node:path'
import { readContainedFileText } from './contained-fs'
import {
  HYGIENE_IGNORED_DIRS,
  HYGIENE_MAX_FILE_BYTES,
  HYGIENE_MAX_HTML_FILES,
  type BrandIpCategory,
  type BrandIpCheck
} from './contracts'
import { CATEGORY_WEIGHTS, getHtmlAttr, shouldSkipHygieneFile } from './hygiene-constants'
import { isPathWithin, toPosixRelative } from './scrub-and-guards'

export type HtmlMetadataInspection = {
  readonly hasLang: boolean
  readonly hasTitle: boolean
  readonly hasDescription: boolean
  readonly hasOgTitle: boolean
  readonly hasOgImage: boolean
  readonly hasIcon: boolean
  readonly cspMetaContent?: string
}

export function inspectHtmlMetadata(html: string): HtmlMetadataInspection {
  const hasLang = /<html\b[^>]*\blang\s*=\s*(?:"[^"\s][^"]*"|'[^'\s][^']*'|[^\s"'=<>]+)/i.test(html)
  const hasTitle = /<title\b[^>]*>[\s\S]*?\S[\s\S]*?<\/title>/i.test(html)

  let hasDescription = false
  let hasOgTitle = false
  let hasOgImage = false
  let cspMetaContent: string | undefined

  for (const match of html.matchAll(/<meta\b[^>]*>/gi)) {
    const tag = match[0]
    const content = getHtmlAttr(tag, 'content')?.trim() ?? ''
    if (!content) {
      continue
    }
    const name = getHtmlAttr(tag, 'name')?.trim().toLowerCase()
    const property = getHtmlAttr(tag, 'property')?.trim().toLowerCase()
    const httpEquiv = getHtmlAttr(tag, 'http-equiv')?.trim().toLowerCase()
    if (name === 'description') {
      hasDescription = true
    }
    if (property === 'og:title') {
      hasOgTitle = true
    }
    if (property === 'og:image') {
      hasOgImage = true
    }
    if (httpEquiv === 'content-security-policy') {
      cspMetaContent = content
    }
  }

  let hasIcon = false
  for (const match of html.matchAll(/<link\b[^>]*>/gi)) {
    const rel = getHtmlAttr(match[0], 'rel')?.trim().toLowerCase() ?? ''
    if (/\bicon\b/.test(rel)) {
      hasIcon = true
      break
    }
  }

  return { hasLang, hasTitle, hasDescription, hasOgTitle, hasOgImage, hasIcon, cspMetaContent }
}

export async function collectHygieneFiles(
  resolvedCwd: string,
  canonicalCwd: string,
  maxFiles: number
): Promise<{ files: string[]; truncated: boolean }> {
  const files: string[] = []
  const queue: string[] = [resolvedCwd]
  const visitedDirs = new Set<string>([canonicalCwd])
  const visitedFiles = new Set<string>()
  let truncated = false

  while (queue.length > 0) {
    const dir = queue.shift()!
    const entries = await fs.readdir(dir, { withFileTypes: true }).catch(() => [] as Dirent[])
    entries.sort((a, b) => a.name.localeCompare(b.name))

    for (const entry of entries) {
      const fullPath = path.join(dir, entry.name)
      if (entry.isSymbolicLink()) {
        const realTarget = await fs.realpath(fullPath).catch(() => null)
        if (!realTarget || !isPathWithin(realTarget, canonicalCwd)) {
          continue
        }
        const targetStat = await fs.stat(realTarget).catch(() => null)
        if (!targetStat) {
          continue
        }
        if (targetStat.isDirectory()) {
          const targetRelSegments = path.relative(canonicalCwd, realTarget).split(path.sep)
          const targetIgnored =
            HYGIENE_IGNORED_DIRS.has(entry.name) ||
            HYGIENE_IGNORED_DIRS.has(path.basename(realTarget)) ||
            targetRelSegments.some((seg) => HYGIENE_IGNORED_DIRS.has(seg))
          if (!targetIgnored && !visitedDirs.has(realTarget)) {
            visitedDirs.add(realTarget)
            queue.push(fullPath)
          }
          continue
        }
        if (
          targetStat.isFile() &&
          !shouldSkipHygieneFile(entry.name) &&
          !visitedFiles.has(realTarget)
        ) {
          if (files.length >= maxFiles) {
            truncated = true
            return { files, truncated }
          }
          visitedFiles.add(realTarget)
          files.push(fullPath)
        }
        continue
      }

      if (entry.isDirectory()) {
        if (HYGIENE_IGNORED_DIRS.has(entry.name)) {
          continue
        }
        const realDir = await fs.realpath(fullPath).catch(() => null)
        if (!realDir || !isPathWithin(realDir, canonicalCwd) || visitedDirs.has(realDir)) {
          continue
        }
        visitedDirs.add(realDir)
        queue.push(fullPath)
        continue
      }

      if (entry.isFile() && !shouldSkipHygieneFile(entry.name)) {
        const realFile = await fs.realpath(fullPath).catch(() => null)
        if (!realFile || !isPathWithin(realFile, canonicalCwd) || visitedFiles.has(realFile)) {
          continue
        }
        if (files.length >= maxFiles) {
          truncated = true
          return { files, truncated }
        }
        visitedFiles.add(realFile)
        files.push(fullPath)
      }
    }
  }

  return { files, truncated }
}

export async function discoverEntryHtmlFiles(
  resolvedCwd: string,
  canonicalCwd: string
): Promise<{ rel: string; text: string }[]> {
  const results: { rel: string; text: string }[] = []
  const seen = new Set<string>()
  const dirsToCheck = [resolvedCwd, path.join(resolvedCwd, 'public'), path.join(resolvedCwd, 'src')]

  for (const dir of dirsToCheck) {
    if (results.length >= HYGIENE_MAX_HTML_FILES) {
      break
    }
    const entries = await fs.readdir(dir, { withFileTypes: true }).catch(() => [] as Dirent[])
    entries.sort((a, b) => a.name.localeCompare(b.name))
    for (const entry of entries) {
      if (results.length >= HYGIENE_MAX_HTML_FILES) {
        break
      }
      if (!entry.name.toLowerCase().endsWith('.html')) {
        continue
      }
      const abs = path.join(dir, entry.name)
      const loaded = await readContainedFileText(
        abs,
        resolvedCwd,
        HYGIENE_MAX_FILE_BYTES,
        canonicalCwd
      )
      if (!loaded || seen.has(loaded.realPath)) {
        continue
      }
      seen.add(loaded.realPath)
      results.push({ rel: toPosixRelative(resolvedCwd, abs), text: loaded.text })
    }
  }

  return results
}

export function summarizeSecretMatches(
  matches: readonly { location: string; label: string }[]
): string {
  const preview = matches.slice(0, 5).map((m) => `${m.label} at ${m.location}`)
  const extra = matches.length > 5 ? ` (+${matches.length - 5} more)` : ''
  return `${preview.join(', ')}${extra}`
}

export function computeHygieneScore(checks: readonly BrandIpCheck[]): number {
  if (checks.length === 0) {
    return 0
  }
  const buckets = new Map<BrandIpCategory, number[]>()
  let hasSecretFail = false

  for (const check of checks) {
    if (check.category === 'secrets' && check.status === 'fail') {
      hasSecretFail = true
    }
    const value = check.status === 'pass' ? 1 : check.status === 'warn' ? 0.5 : 0
    let bucket = buckets.get(check.category)
    if (!bucket) {
      bucket = []
      buckets.set(check.category, bucket)
    }
    bucket.push(value)
  }

  let weightedSum = 0
  let totalWeight = 0
  for (const [category, values] of buckets.entries()) {
    const weight = CATEGORY_WEIGHTS[category]
    const avg = values.reduce((acc, v) => acc + v, 0) / values.length
    weightedSum += avg * weight
    totalWeight += weight
  }

  if (totalWeight === 0) {
    return 0
  }
  let score = Math.round((weightedSum / totalWeight) * 100)
  if (hasSecretFail) {
    score = Math.min(score, 45)
  }
  return Math.max(0, Math.min(100, score))
}
