// @vitest-environment happy-dom
import { createElement } from 'react'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  extractNotebookPayload,
  extractSarifPayload,
  extractYamlPayload
} from './ceruden-engine-bridge'
import { CerudenRunnersSettingsPanel } from './CerudenRunnersSettingsPanel'
import { CerudenSecurityHygienePanel } from './CerudenSecurityHygienePanel'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('ceruden-engine-bridge payload helpers', () => {
  it('normalizes YAML, Colab notebook, and SARIF responses across return shapes', () => {
    expect(extractYamlPayload({ modelsYaml: 'providers: {}' })).toBe('providers: {}')
    expect(extractYamlPayload('raw: true')).toBe('raw: true')
    expect(
      extractNotebookPayload({ notebook: { nbformat: 4 } }, 'Qwen/Qwen2.5-Coder').filename
    ).toContain('ceruden-colab-l4-')
    expect(
      extractSarifPayload({ savedPath: '.ceruden/hygiene.sarif', sarifJson: '{"version":"2.1.0"}' })
    ).toEqual({
      filename: 'ceruden-hygiene.sarif.json',
      json: '{"version":"2.1.0"}',
      savedPath: '.ceruden/hygiene.sarif'
    })
  })
})

describe('Ceruden settings panels', () => {
  it('probes local open-weight runners, copies models.yaml, and exports Colab L4 notebook', async () => {
    const writeText = vi.fn(async () => {})
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })

    const runners = {
      listCatalog: vi.fn(async () => [
        {
          id: 'ollama',
          name: 'Ollama',
          defaultBaseUrl: 'http://127.0.0.1:11434/v1',
          summary: 'Local daemon'
        }
      ]),
      probe: vi.fn(async () => ({
        id: 'ollama',
        baseUrl: 'http://127.0.0.1:11434/v1',
        reachable: true,
        latencyMs: 14,
        models: ['qwen2.5-coder:14b']
      })),
      renderModelsYaml: vi.fn(async () => ({ modelsYaml: 'providers:\n  ollama: {}' })),
      generateColabNotebook: vi.fn(async () => ({ nbformat: 4, cells: [] }))
    }
    vi.stubGlobal('api', { cerudenTools: { runners } })

    render(createElement(CerudenRunnersSettingsPanel))
    await waitFor(() => expect(runners.listCatalog).toHaveBeenCalled())

    // The built-in catalog shows until the host's list lands.
    fireEvent.click(await screen.findByRole('button', { name: /Probe/i }))
    await waitFor(() => expect(screen.getByText(/Online · 14ms/i)).toBeTruthy())

    fireEvent.click(screen.getByRole('button', { name: /models\.yaml/i }))
    await waitFor(() => expect(writeText).toHaveBeenCalledWith('providers:\n  ollama: {}'))

    fireEvent.click(screen.getByRole('button', { name: /Export Colab L4/i }))
    await waitFor(() =>
      expect(runners.generateColabNotebook).toHaveBeenCalledWith({
        modelId: 'Qwen/Qwen2.5-Coder-14B-Instruct',
        quantization: 'Q4_K_M'
      })
    )
  })

  it('runs security/license/brand hygiene audit and exports SARIF 2.1.0', async () => {
    const hygiene = {
      runAudit: vi.fn(async () => ({
        score: 92,
        counts: { pass: 5, warn: 1, fail: 0 },
        checks: [
          {
            id: 'agpl-check',
            category: 'licenses',
            label: 'AGPL/GPL dependency scan',
            status: 'pass',
            detail: 'Zero copyleft packages detected.'
          }
        ]
      })),
      exportSarif: vi.fn(async () => ({
        savedPath: '/repo/.perient/security/hygiene.sarif',
        sarifJson: '{"version":"2.1.0","runs":[]}'
      }))
    }
    vi.stubGlobal('api', { cerudenTools: { hygiene } })

    render(createElement(CerudenSecurityHygienePanel))
    const input = screen.getByLabelText(/Workspace path to audit/i)
    fireEvent.change(input, { target: { value: '/repo' } })

    fireEvent.click(screen.getByRole('button', { name: /Run audit/i }))
    await waitFor(() => expect(screen.getByText('Score 92/100')).toBeTruthy())
    expect(screen.getByText('AGPL/GPL dependency scan')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: /Export SARIF 2\.1\.0/i }))
    await waitFor(() =>
      expect(hygiene.exportSarif).toHaveBeenCalledWith({ workspacePath: '/repo' })
    )
  })
})
