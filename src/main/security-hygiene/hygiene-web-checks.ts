// Adapted from can1357/oh-my-pi (MIT, see resources/licenses/oh-my-pi/LICENSE)
// and Ceruden design, hygiene, and open-weight runner modules.

import * as path from 'node:path'
import type { WorkspaceDesignScan } from '../design-audit/design-engine'
import { readContainedFileText } from './contained-fs'
import {
  HYGIENE_MAX_FILE_BYTES,
  type BrandIpCheck,
  type BrandIpCheckStatus,
  type BrandIpDesignSignalsSummary
} from './contracts'
import {
  BASELINE_HEADERS,
  HEADER_CONFIG_CANDIDATES,
  stripConfigComments
} from './hygiene-constants'
import { inspectHtmlMetadata } from './hygiene-discovery'

export async function runWebAndTokenHygieneChecks(
  resolvedCwd: string,
  canonicalCwd: string,
  htmlFiles: readonly { readonly rel: string; readonly text: string }[],
  designScan: WorkspaceDesignScan
): Promise<{
  readonly checks: BrandIpCheck[]
  readonly designSignals?: BrandIpDesignSignalsSummary
}> {
  const checks: BrandIpCheck[] = []

  const rootRobots = await readContainedFileText(
    path.join(resolvedCwd, 'robots.txt'),
    resolvedCwd,
    HYGIENE_MAX_FILE_BYTES,
    canonicalCwd
  )
  const publicRobots = rootRobots
    ? null
    : await readContainedFileText(
        path.join(resolvedCwd, 'public', 'robots.txt'),
        resolvedCwd,
        HYGIENE_MAX_FILE_BYTES,
        canonicalCwd
      )
  const robotsLoc = rootRobots ? 'robots.txt' : publicRobots ? 'public/robots.txt' : undefined
  checks.push(
    robotsLoc
      ? {
          id: 'metadata-robots',
          category: 'metadata',
          label: 'robots.txt',
          status: 'pass',
          detail: `Found ${robotsLoc}.`,
          locations: [robotsLoc]
        }
      : {
          id: 'metadata-robots',
          category: 'metadata',
          label: 'robots.txt',
          status: 'warn',
          detail:
            htmlFiles.length > 0
              ? 'No robots.txt found at workspace root or public/robots.txt.'
              : 'No robots.txt found (and no entry HTML files detected).',
          remediation: 'Add a robots.txt if this project publishes a web surface.'
        }
  )

  const htmlCspSources: { rel: string; content: string }[] = []
  if (htmlFiles.length > 0) {
    const missingLang: string[] = []
    const missingTitle: string[] = []
    const missingDesc: string[] = []
    const missingOg: string[] = []
    const missingIcon: string[] = []

    for (const htmlFile of htmlFiles) {
      const meta = inspectHtmlMetadata(htmlFile.text)
      if (!meta.hasLang) {
        missingLang.push(htmlFile.rel)
      }
      if (!meta.hasTitle) {
        missingTitle.push(htmlFile.rel)
      }
      if (!meta.hasDescription) {
        missingDesc.push(htmlFile.rel)
      }
      if (!meta.hasOgTitle || !meta.hasOgImage) {
        missingOg.push(htmlFile.rel)
      }
      if (!meta.hasIcon) {
        missingIcon.push(htmlFile.rel)
      }
      if (meta.cspMetaContent) {
        htmlCspSources.push({ rel: htmlFile.rel, content: meta.cspMetaContent })
      }
    }

    const pushHtmlCheck = (
      id: string,
      label: string,
      missing: string[],
      remediation: string
    ): void => {
      checks.push(
        missing.length === 0
          ? {
              id,
              category: 'metadata',
              label,
              status: 'pass',
              detail: `Present in all ${htmlFiles.length} entry HTML file${htmlFiles.length === 1 ? '' : 's'}.`
            }
          : {
              id,
              category: 'metadata',
              label,
              status: 'warn',
              detail: `Missing in ${missing.length}/${htmlFiles.length} entry HTML file${htmlFiles.length === 1 ? '' : 's'}: ${missing.join(', ')}.`,
              locations: missing,
              remediation
            }
      )
    }

    pushHtmlCheck(
      'metadata-html-lang',
      'HTML lang attribute',
      missingLang,
      'Add `lang="en"` (or primary language) on `<html>`.'
    )
    pushHtmlCheck(
      'metadata-html-title',
      'HTML <title>',
      missingTitle,
      'Add a descriptive `<title>` element in `<head>`.'
    )
    pushHtmlCheck(
      'metadata-html-description',
      'Meta description',
      missingDesc,
      'Add `<meta name="description" content="...">` in `<head>`.'
    )
    pushHtmlCheck(
      'metadata-html-opengraph',
      'OpenGraph tags (og:title / og:image)',
      missingOg,
      'Add both `og:title` and `og:image` meta tags for consistent link previews.'
    )
    pushHtmlCheck(
      'metadata-html-icon',
      'Favicon link',
      missingIcon,
      'Add `<link rel="icon" href="...">` in `<head>`.'
    )
  }

  const headerConfigs: { rel: string; text: string }[] = []
  for (const candidate of HEADER_CONFIG_CANDIDATES) {
    const loaded = await readContainedFileText(
      path.join(resolvedCwd, candidate),
      resolvedCwd,
      HYGIENE_MAX_FILE_BYTES,
      canonicalCwd
    )
    if (!loaded) {
      continue
    }
    headerConfigs.push({ rel: candidate, text: stripConfigComments(loaded.text, candidate) })
  }

  if (headerConfigs.length === 0 && htmlCspSources.length === 0) {
    checks.push({
      id: 'headers-config',
      category: 'headers',
      label: 'HTTP security header config',
      status: 'warn',
      detail:
        'No static security header config found (checked next.config.*, vercel.json, netlify.toml, _headers, public/_headers, and HTML CSP meta tags).',
      remediation:
        'Configure Content-Security-Policy, X-Content-Type-Options, X-Frame-Options (or frame-ancestors), Referrer-Policy, and Strict-Transport-Security at your host or framework edge.'
    })
  } else {
    for (const header of BASELINE_HEADERS) {
      const foundIn: string[] = []
      for (const cfg of headerConfigs) {
        if (header.re.test(cfg.text)) {
          foundIn.push(cfg.rel)
        }
      }
      if (header.id === 'headers-csp') {
        for (const meta of htmlCspSources) {
          foundIn.push(`${meta.rel} (meta)`)
        }
      }
      checks.push(
        foundIn.length > 0
          ? {
              id: header.id,
              category: 'headers',
              label: header.label,
              status: 'pass',
              detail: `Configured in ${foundIn.join(', ')}.`,
              locations: foundIn
            }
          : {
              id: header.id,
              category: 'headers',
              label: header.label,
              status: 'warn',
              detail: `${header.label} not found in discovered header configs.`,
              remediation: `Define the ${header.label} response header in your hosting or framework config.`
            }
      )
    }
  }

  let designSignals: BrandIpDesignSignalsSummary | undefined
  if (designScan.scannedFiles > 0) {
    const cssTokenCount = Object.keys(designScan.cssTokens).length
    const rawHexDriftCount = designScan.rawHexDrift.length
    const baselineJuryComposite = designScan.baselineJury.composite
    designSignals = {
      scannedFiles: designScan.scannedFiles,
      cssTokenCount,
      rawHexDriftCount,
      baselineJuryComposite
    }
    const status: BrandIpCheckStatus =
      cssTokenCount > 0 && rawHexDriftCount === 0 && baselineJuryComposite >= 8
        ? 'pass'
        : baselineJuryComposite < 6 || (rawHexDriftCount > 10 && cssTokenCount === 0)
          ? 'fail'
          : 'warn'
    checks.push({
      id: 'brand-tokens-summary',
      category: 'brand-tokens',
      label: 'Design tokens & drift',
      status,
      detail: `Scanned ${designScan.scannedFiles} UI file${designScan.scannedFiles === 1 ? '' : 's'}: ${cssTokenCount} CSS token${cssTokenCount === 1 ? '' : 's'}, ${rawHexDriftCount} raw color drift finding${rawHexDriftCount === 1 ? '' : 's'}, Design Jury composite ${baselineJuryComposite.toFixed(1)}/10.`,
      ...(status !== 'pass'
        ? {
            remediation:
              'Define semantic CSS custom properties/DTCG tokens and replace hardcoded color literals.'
          }
        : {})
    })
  } else {
    checks.push({
      id: 'brand-tokens-summary',
      category: 'brand-tokens',
      label: 'Design tokens & drift',
      status: 'warn',
      detail: 'No UI/CSS files scanned for brand tokens.'
    })
  }

  return designSignals ? { checks, designSignals } : { checks }
}
