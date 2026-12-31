import * as fs from 'node:fs/promises'
import * as os from 'node:os'
import * as path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { runSecretsHygieneChecks } from '../security-hygiene/hygiene-secrets'
import {
  importSarifToWorkspace,
  loadWorkspaceSecurityFindings
} from '../security-hygiene/sarif-import-load'
import {
  cerudenBaselinePath,
  legacyBaselinePaths,
  loadScanBaseline,
  saveScanBaseline
} from './scan-baseline'
import { loadDesignState, mutateDesignState } from './state-store'
import type { WorkspaceDesignScan } from './workspace-scan-types'

const tempDirs: string[] = []

async function makeTempDir(prefix: string): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), prefix))
  tempDirs.push(dir)
  return dir
}

function makeScanFixture(target: string, composite: number): WorkspaceDesignScan {
  return {
    scannedFiles: 4,
    cssTokens: { '--surface': '#f6f3ec' },
    rawHexDrift: [],
    tailwindArbitrary: [],
    missingAria: [],
    layoutRisks: [],
    placeholderCopy: [],
    contrastChecks: [],
    allFindings: [],
    baselineJury: {
      target,
      composite,
      passed: composite >= 8,
      blockers: [],
      lanes: [
        { lane: 'designer', weight: 0.25, score: composite, notes: 'Clean.' },
        { lane: 'critic', weight: 0.2, score: composite, notes: 'Clean.' },
        { lane: 'brand', weight: 0.2, score: composite, notes: 'Clean.' },
        { lane: 'accessibility', weight: 0.2, score: composite, notes: 'Clean.' },
        { lane: 'copy', weight: 0.15, score: composite, notes: 'Clean.' }
      ]
    }
  }
}

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => fs.rm(dir, { recursive: true, force: true })))
})

describe('scan-baseline .ceruden migration and legacy .perient/.voveo fallback', () => {
  it('writes baselines to .ceruden/baseline-scan.json without creating .voveo/', async () => {
    const ws = await makeTempDir('ceruden-baseline-write-')
    const scan = makeScanFixture('studio', 9.2)

    expect(cerudenBaselinePath(ws)).toBe(path.join(ws, '.ceruden', 'baseline-scan.json'))
    expect(legacyBaselinePaths(ws)).toEqual([
      path.join(ws, '.perient', 'baseline-scan.json'),
      path.join(ws, '.voveo', 'baseline-scan.json')
    ])

    const writtenPath = await saveScanBaseline(ws, scan)
    expect(writtenPath).toBe(cerudenBaselinePath(ws))

    const stat = await fs.stat(cerudenBaselinePath(ws))
    expect(stat.isFile()).toBe(true)
    await expect(fs.stat(path.join(ws, '.voveo'))).rejects.toMatchObject({ code: 'ENOENT' })

    const loaded = await loadScanBaseline(ws)
    expect(loaded?.baselineJury.target).toBe('studio')
    expect(loaded?.baselineJury.composite).toBe(9.2)
    expect(typeof loaded?.savedAt).toBe('number')
  })

  it('transparently falls back to legacy .voveo/baseline-scan.json when .perient/ does not exist', async () => {
    const ws = await makeTempDir('ceruden-baseline-legacy-')
    const legacyScan = makeScanFixture('legacy-workspace', 8.4)
    const legacyPath = path.join(ws, '.voveo', 'baseline-scan.json')

    await fs.mkdir(path.dirname(legacyPath), { recursive: true })
    await fs.writeFile(
      legacyPath,
      JSON.stringify({ ...legacyScan, savedAt: 1_700_000_000 }),
      'utf8'
    )

    const loaded = await loadScanBaseline(ws)
    expect(loaded?.baselineJury.target).toBe('legacy-workspace')
    expect(loaded?.baselineJury.composite).toBe(8.4)
    expect(loaded?.savedAt).toBe(1_700_000_000)

    // Saving a new baseline writes to .ceruden/ and takes precedence on subsequent reads.
    const nextScan = makeScanFixture('migrated-workspace', 9.5)
    await saveScanBaseline(ws, nextScan)

    const migrated = await loadScanBaseline(ws)
    expect(migrated?.baselineJury.target).toBe('migrated-workspace')
    expect(migrated?.baselineJury.composite).toBe(9.5)
  })

  it('does not mask a corrupt .perient/baseline-scan.json with stale legacy .voveo data', async () => {
    const ws = await makeTempDir('ceruden-baseline-corrupt-')
    const legacyPath = path.join(ws, '.voveo', 'baseline-scan.json')
    const primaryPath = path.join(ws, '.perient', 'baseline-scan.json')

    await fs.mkdir(path.dirname(legacyPath), { recursive: true })
    await fs.writeFile(legacyPath, JSON.stringify(makeScanFixture('stale', 8.1)), 'utf8')
    await fs.mkdir(path.dirname(primaryPath), { recursive: true })
    await fs.writeFile(primaryPath, '{not valid json', 'utf8')

    expect(await loadScanBaseline(ws)).toBeNull()
  })
})

describe('design state and security reports', () => {
  it('moves design state from .voveo to .ceruden on the next save', async () => {
    const ws = await makeTempDir('ceruden-design-state-')
    await fs.mkdir(path.join(ws, '.voveo'))
    await fs.writeFile(
      path.join(ws, '.voveo', 'design-state.json'),
      JSON.stringify({ stageUrl: 'http://127.0.0.1:1234' }),
      'utf8'
    )
    await mutateDesignState(ws, (state) => ({ ...state, detailMode: 'full' }))
    const saved = JSON.parse(
      await fs.readFile(path.join(ws, '.ceruden', 'design-state.json'), 'utf8')
    )
    expect(saved).toMatchObject({ stageUrl: 'http://127.0.0.1:1234', detailMode: 'full' })
    expect((await loadDesignState(ws)).detailMode).toBe('full')
  })

  it('writes security reports to .ceruden and still loads earlier folders', async () => {
    const ws = await makeTempDir('ceruden-security-dirs-')
    const report = (ruleId: string) => ({
      version: '2.1.0',
      runs: [
        {
          tool: { driver: { name: 'scanner' } },
          results: [{ ruleId, level: 'error', message: { text: ruleId } }]
        }
      ]
    })
    for (const dir of ['.perient', '.voveo']) {
      await fs.mkdir(path.join(ws, dir, 'security'), { recursive: true })
      await fs.writeFile(
        path.join(ws, dir, 'security', 'old.sarif'),
        JSON.stringify(report(`rule-${dir.slice(1)}`)),
        'utf8'
      )
    }
    const saved = await importSarifToWorkspace(ws, report('rule-new'), 'new.sarif')
    expect(saved.relativePath).toBe('.ceruden/security/new.sarif.json')
    const { findings } = await loadWorkspaceSecurityFindings(ws)
    expect(findings.map((finding) => finding.ruleId).sort()).toEqual([
      'rule-new',
      'rule-perient',
      'rule-voveo'
    ])
  })
})

describe('hygiene-secrets .perient and legacy .voveo gitignore checks', () => {
  async function checkLocalState(gitignore: string, setup?: (ws: string) => Promise<void>) {
    const ws = await makeTempDir('ceruden-hygiene-')
    await fs.writeFile(path.join(ws, '.gitignore'), gitignore, 'utf8')
    if (setup) {
      await setup(ws)
    }
    const canonical = await fs.realpath(ws)
    const checks = await runSecretsHygieneChecks({
      resolvedCwd: ws,
      canonicalCwd: canonical,
      files: [],
      rootNamesLower: new Map([['.gitignore', '.gitignore']]),
      includeTests: false
    })
    return checks.find((check) => check.id === 'secrets-voveo-state')
  }

  it('covers the current .ceruden state paths', async () => {
    expect((await checkLocalState('.ceruden-pairing\n.ceruden/security/\n'))?.status).toBe('pass')
    const unignored = await checkLocalState('.env\n', async (ws) => {
      await fs.writeFile(path.join(ws, '.ceruden-pairing'), '{}', { mode: 0o600 })
    })
    expect(unignored?.locations).toEqual(['.ceruden-pairing'])
  })

  it('accepts .perient/, .perient-pairing, and legacy .voveo/ gitignore entries', async () => {
    expect((await checkLocalState('.perient/\n'))?.status).toBe('pass')
    expect((await checkLocalState('.perient-pairing\n.perient/security/\n'))?.status).toBe('pass')
    expect((await checkLocalState('.voveo/\n'))?.status).toBe('pass')
    expect((await checkLocalState('.voveo-pairing\n.voveo/security/\n'))?.status).toBe('pass')
  })

  it('fails when .perient or legacy .voveo pairing files exist unignored or world-readable', async () => {
    const unignoredPrevious = await checkLocalState('.env\n', async (ws) => {
      await fs.writeFile(path.join(ws, '.perient-pairing'), '{}', { mode: 0o600 })
    })
    expect(unignoredPrevious?.status).toBe('fail')
    expect(unignoredPrevious?.locations).toContain('.perient-pairing')

    const unignoredLegacy = await checkLocalState('.perient/\n', async (ws) => {
      await fs.mkdir(path.join(ws, '.voveo'), { recursive: true })
      await fs.writeFile(path.join(ws, '.voveo', 'pairing.json'), '{}', { mode: 0o600 })
    })
    expect(unignoredLegacy?.status).toBe('fail')
    expect(unignoredLegacy?.locations).toContain('.voveo/pairing.json')

    if (process.platform !== 'win32') {
      const broadPerms = await checkLocalState(
        '.perient-pairing\n.perient/security/\n',
        async (ws) => {
          const pairingFile = path.join(ws, '.perient-pairing')
          await fs.writeFile(pairingFile, '{}', 'utf8')
          await fs.chmod(pairingFile, 0o644)
        }
      )
      expect(broadPerms?.status).toBe('fail')
      expect(broadPerms?.detail).toContain('0600')
    }
  })
})
