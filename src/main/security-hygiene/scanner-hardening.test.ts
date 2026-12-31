import * as fs from 'node:fs/promises'
import * as os from 'node:os'
import * as path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { extractWorkspaceDtcgTokens } from '../design-audit/dtcg-extract'
import { flattenDtcg, type FlatToken } from '../design-audit/dtcg-pairs'
import { atomicWriteJson } from '../design-audit/state-store'
import {
  checkWcagContrast,
  parseDtcgColorObjectToHex,
  suggestAccessibleColor
} from '../design-audit/wcag-contrast'
import { scanWorkspaceDesignSignals } from '../design-audit/workspace-scan'
import { extractProbedModels } from '../open-weight-runners/probe-response'
import { sanitizeLocalModelName } from '../open-weight-runners/validation'
import { joinPrefix } from './token-prefix'
import { gitignoreCoversTarget, parseGitignorePatterns } from './hygiene-constants'
import { findCopyleftLicenseMatches, runLicenseHygieneChecks } from './hygiene-licenses'
import { formatSecurityFindingsMarkdown } from './sarif-markdown'
import { scrubSecurityBlock, scrubSecurityLine } from './scrub-and-guards'

const tempDirs: string[] = []

async function makeTempDir(prefix: string): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), prefix))
  tempDirs.push(dir)
  return dir
}

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => fs.rm(dir, { recursive: true, force: true })))
})

describe('security & design engine hardening', () => {
  it('blocks NUL/surrogate secret scrubber bypasses and extended token shapes', () => {
    const awsKey = `${joinPrefix('AK', 'IA')}IOSFODNN7EXAMPLE`
    const nulSplit = `leak ${joinPrefix('AK', 'IA')}\u0000IOSFODNN7EXAMPLE here`
    const surrogateSplit = `leak ${joinPrefix('AK', 'IA')}\uD800IOSFODNN7EXAMPLE here`
    const hfToken = `${joinPrefix('h', 'f_')}AbCdEfGhIjKlMnOp`
    const yaToken = `${joinPrefix('ya', '29.')}a0AfH6SMExample1234`
    const glToken = `${joinPrefix('gl', 'pat-')}AbCdEfGhIjKlMn`
    const whToken = `${joinPrefix('wh', 'sec_')}AbCdEfGhIjKlMn`
    const basicAuth = `Basic ${Buffer.from('user:s3cr3tpass').toString('base64')}`

    for (const sample of [
      nulSplit,
      surrogateSplit,
      `my_${awsKey}`,
      hfToken,
      yaToken,
      'postgres://admin:s3cr3tVal99@db.internal:5432/prod',
      'https://admin:s3cr3tVal99@example.com/api',
      'x-api-key: some-value',
      '{"client_secret": "some-value"}',
      basicAuth,
      'AWS_SECRET_ACCESS_KEY: some-value'
    ]) {
      expect(scrubSecurityLine(sample, 200)).toBe('[redacted]')
      expect(scrubSecurityBlock(sample, 200)).toBe('[redacted]')
    }

    expect(
      extractProbedModels('ollama', { models: [{ name: awsKey }, { name: 'llama3:8b' }] })
    ).toEqual(['llama3:8b'])
    expect(sanitizeLocalModelName(glToken, 'fallback')).toBe('fallback')
    expect(sanitizeLocalModelName(whToken, 'fallback')).toBe('fallback')
    expect(sanitizeLocalModelName('qwen2.5-coder:7b', 'fallback')).toBe('qwen2.5-coder:7b')
  })

  it('rejects out-of-workspace traversal and symlink reads in design scanners', async () => {
    const base = await makeTempDir('ceruden-scan-')
    const ws = path.join(base, 'ws')
    const outside = path.join(base, 'outside')
    await fs.mkdir(ws, { recursive: true })
    await fs.mkdir(outside, { recursive: true })
    const outsideCss = path.join(outside, 'leak.css')
    const outsideTheme = path.join(outside, 'theme.json')
    await fs.writeFile(outsideCss, ':root { --secret-color: #123456; }\n', 'utf8')
    await fs.writeFile(outsideTheme, JSON.stringify({ colors: { leak: '#654321' } }), 'utf8')
    await fs.symlink(outsideCss, path.join(ws, 'link.css'))
    await fs.symlink(outsideTheme, path.join(ws, 'theme.json'))

    for (const targetPath of ['../outside/leak.css', outsideCss, 'link.css']) {
      const scan = await scanWorkspaceDesignSignals(ws, { targetPath })
      expect(scan.scannedFiles).toBe(0)
      expect(scan.cssTokens).toEqual({})

      const dtcg = await extractWorkspaceDtcgTokens(ws, { targetPath })
      expect(dtcg.scannedFiles).toBe(0)
    }

    const pass3 = await extractWorkspaceDtcgTokens(ws)
    expect(pass3.tokenCount).toBe(0)
    expect(JSON.stringify(pass3.document)).not.toContain('654321')
  })

  it('handles WCAG alpha, unrounded AA thresholds, NaN DTCG colors, and circular flattenDtcg', () => {
    const transparentHex = checkWcagContrast('#ffffff00', '#000000')
    expect(transparentHex?.ratio).toBe(1)
    expect(transparentHex?.aaNormal).toBe(false)

    const transparentRgba = checkWcagContrast('rgba(255, 255, 255, 0)', '#000000')
    expect(transparentRgba?.ratio).toBe(1)
    expect(transparentRgba?.aaNormal).toBe(false)

    expect(checkWcagContrast('#000000', '#ffffff80')).toBeNull()

    // Exact ratio is 4.499795 (< 4.5): must not round up to AA pass.
    const borderline = checkWcagContrast('#707972', '#ffffff')
    expect(borderline?.aaNormal).toBe(false)
    expect(borderline?.ratio).toBe(4.49)

    const suggested = suggestAccessibleColor('#0599aa', '#ffffff', 4.5)
    expect(suggested).not.toBeNull()
    expect(checkWcagContrast(suggested!, '#ffffff')?.aaNormal).toBe(true)

    expect(
      parseDtcgColorObjectToHex({ colorSpace: 'srgb', components: [Number.NaN, 0, 0] })
    ).toBeNull()

    const out: FlatToken[] = []
    flattenDtcg(null as unknown as Record<string, unknown>, [], undefined, out)
    const circular: Record<string, unknown> = {}
    circular.self = circular
    flattenDtcg(circular, [], undefined, out)
    expect(out).toEqual([])
  })

  it('evaluates gitignore negation, directory rules, anchoring, and globstars', () => {
    expect(gitignoreCoversTarget(parseGitignorePatterns('.env\n!.env\n'), ['.env'])).toBe(false)
    expect(gitignoreCoversTarget(parseGitignorePatterns('.env/\n'), ['.env'])).toBe(false)
    expect(gitignoreCoversTarget(parseGitignorePatterns('.env/\n'), ['.env/'])).toBe(true)
    expect(gitignoreCoversTarget(parseGitignorePatterns('/.env\n'), ['.env'])).toBe(true)
    expect(gitignoreCoversTarget(parseGitignorePatterns('/.env\n'), ['sub/.env'])).toBe(false)
    expect(gitignoreCoversTarget(parseGitignorePatterns('**/.env\n'), ['a/b/.env'])).toBe(true)
  })

  it('escapes backticks and carriage returns in SARIF markdown output', () => {
    const md = formatSecurityFindingsMarkdown({
      disclaimer: 'Note\r## Inject',
      sources: ['src/`evil`.sarif'],
      summary: {
        total: 1,
        bySeverity: { critical: 0, high: 1, medium: 0, low: 0, info: 0 },
        byStatus: { confirmed: 1, hypothesis: 0, open: 0 },
        sources: ['src/`evil`.sarif']
      },
      findings: [
        {
          id: 'f1',
          ruleId: 'R`1',
          title: 'Bad `title`\r## heading',
          severity: 'high',
          status: 'confirmed',
          confidence: 'high',
          file: 'a`b.ts',
          startLine: 1,
          tags: [],
          cwe: ['CWE-79'],
          source: 'scan.sarif',
          summary: 'Line1\rLine2',
          remediation: 'Fix\rNow'
        }
      ]
    })
    expect(md).not.toContain('\r')
    expect(md).toContain('``R`1``')
    expect(md).toContain('``a`b.ts:1``')
    expect(md).toContain('Bad \\`title\\`')
  })

  it('writes atomicWriteJson privately and refuses to overwrite symlinks', async () => {
    const dir = await makeTempDir('ceruden-state-')
    const target = path.join(dir, 'state.json')
    await atomicWriteJson(target, { ok: true })
    if (process.platform !== 'win32') {
      const stat = await fs.stat(target)
      expect(stat.mode & 0o777).toBe(0o600)
    }
    const real = path.join(dir, 'real.json')
    const link = path.join(dir, 'link.json')
    await fs.writeFile(real, '{}', 'utf8')
    await fs.symlink(real, link)
    await expect(atomicWriteJson(link, { pwn: true })).rejects.toThrow(/symlink/i)
  })

  it('flags AGPL and GPL licenses while distinguishing LGPL, dual OR, and permissive SPDX', async () => {
    const checkLicense = async (license: string) => {
      const dir = await makeTempDir('ceruden-lic-')
      const canonical = await fs.realpath(dir)
      await fs.writeFile(
        path.join(dir, 'package.json'),
        JSON.stringify({ name: 'fixture', version: '1.0.0', author: 'Test', license }),
        'utf8'
      )
      const checks = await runLicenseHygieneChecks(
        dir,
        canonical,
        new Map([['package.json', 'package.json']])
      )
      return checks.find((check) => check.id === 'licenses-copyleft')
    }

    for (const strong of [
      'AGPL-3.0-only',
      'AGPL-3.0-or-later',
      'AGPL-3.0',
      'AGPL-3.0+',
      'GPL-3.0-only',
      'GPL-2.0-only',
      'MIT AND GPL-3.0-or-later',
      '(MIT AND GPL-2.0-only) OR AGPL-3.0-only'
    ]) {
      const result = await checkLicense(strong)
      expect(result?.status, strong).toBe('fail')
    }

    expect(findCopyleftLicenseMatches('LGPL-3.0-only')).toEqual([
      { id: 'LGPL-3.0-only', family: 'LGPL', strength: 'weak' }
    ])
    for (const weakOrDual of [
      'LGPL-3.0-only',
      'LGPL-2.1-or-later',
      '(MIT OR GPL-3.0-only)',
      'Apache-2.0 OR AGPL-3.0-only',
      'LGPL-3.0-only OR GPL-3.0-only'
    ]) {
      const result = await checkLicense(weakOrDual)
      expect(result?.status, weakOrDual).toBe('warn')
    }

    for (const permissive of [
      'MIT',
      'Apache-2.0',
      'MIT AND BSD-3-Clause AND Apache-2.0',
      'MPL-2.0'
    ]) {
      const result = await checkLicense(permissive)
      expect(result?.status, permissive).toBe('pass')
    }
  })
})
