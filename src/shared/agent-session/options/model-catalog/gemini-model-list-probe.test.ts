import { describe, expect, it } from 'vitest'
import { parseGeminiModelList, parseGeminiModelListing } from './gemini-model-list-probe'

describe('parseGeminiModelList', () => {
  it('parses bare ids, bullets, markers, labeled rows, and strips ANSI escapes', () => {
    const stdout = [
      'Loaded cached credentials.',
      'Available models:',
      'MODEL',
      '-----',
      '\x1b[32mgemini-3.1-pro-preview\x1b[0m (default)',
      '  * gemini-3.8-flash - Gemini 3.8 Flash (current)',
      '  - Gemini 4 Neon (gemini-4-neon)',
      'gemini-2.5-pro\tGemini 2.5 Pro',
      'auto',
      'Error:',
      '--unknown-flag',
      'gemini-truncated…',
      'None',
      'Models',
      'Something went wrong (details)',
      'gemini-3.8-flash (default)'
    ].join('\n')

    expect(parseGeminiModelList(stdout)).toEqual([
      { id: 'gemini-3.1-pro-preview', label: 'Gemini 3.1 Pro Preview', isDefault: true },
      { id: 'gemini-3.8-flash', label: 'Gemini 3.8 Flash' },
      { id: 'gemini-4-neon', label: 'Gemini 4 Neon' },
      { id: 'gemini-2.5-pro', label: 'Gemini 2.5 Pro' },
      { id: 'auto', label: 'Auto' }
    ])
  })

  it('rejects banners/versions/URLs and handles status markers, tables, columns, and CR lines', () => {
    const stdout = [
      'https://github.com/google-gemini/gemini-cli/releases',
      'DeprecationWarning: punycode is deprecated (DEP0040)',
      'Warning: experimental feature (node:12345)',
      'Error: failed (0.72.0)',
      'Using cached credentials (v0.72.0)',
      '0.72.0',
      'v0.73.0',
      '2026-12-18',
      '123',
      'up-to-date',
      'gemini-cli',
      '| Model | Label | Status |',
      '|---|---|---|',
      '│ gemini-3.1-pro │ Gemini 3.1 Pro │ default │',
      'gemini-3.1-pro (1M)',
      'GEMINI-3.1-PRO (default)',
      'gemini-3.0-pro (2026-01)',
      'Pro (gemini-2.5-pro)',
      '  • gemini-3.0-flash (default) (current) - Fast model',
      'gemini-2.0-flash (preview)\tFlash 2.0\tactive',
      'gemini-2.5-flash  (deprecated)  Flash 2.5',
      '  ✓ gemini-2.5-lite (default, preview)',
      `x${' '.repeat(20_000)}(default) ${' '.repeat(20_000)}z`
    ].join('\r')

    expect(parseGeminiModelList(stdout)).toEqual([
      { id: 'gemini-3.1-pro', label: 'Gemini 3.1 Pro', isDefault: true },
      { id: 'gemini-3.0-pro', label: 'Gemini 3.0 Pro' },
      { id: 'gemini-2.5-pro', label: 'Pro' },
      { id: 'gemini-3.0-flash', label: 'Fast model' },
      { id: 'gemini-2.0-flash', label: 'Flash 2.0' },
      { id: 'gemini-2.5-flash', label: 'Flash 2.5' },
      { id: 'gemini-2.5-lite', label: 'Gemini 2.5 Lite' }
    ])
  })

  it('marks effortsKnown false for ACP model listing entries', () => {
    expect(parseGeminiModelListing('gemini-3.1-pro-preview\n')).toEqual([
      {
        id: 'gemini-3.1-pro-preview',
        label: 'Gemini 3.1 Pro Preview',
        isDefault: false,
        efforts: [],
        effortsKnown: false
      }
    ])
  })
})
