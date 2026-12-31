// Clean-room MIT defensive optional-chained bridge helpers for Ceruden dormant desktop engines.

export type CerudenRunnerId = 'ollama' | 'lmstudio' | 'vllm' | 'llama-cpp'

export type CerudenRunnerCatalogEntry = {
  readonly id: CerudenRunnerId
  readonly name: string
  readonly defaultBaseUrl: string
  readonly summary?: string
}

export type CerudenRunnerProbeResult = {
  readonly id: CerudenRunnerId
  readonly name?: string
  readonly baseUrl: string
  readonly reachable: boolean
  readonly latencyMs?: number
  readonly models: readonly string[]
  readonly error?: string
}

export type CerudenRunnersBridge = {
  readonly listCatalog: () => Promise<readonly CerudenRunnerCatalogEntry[]>
  readonly probe: (args: {
    readonly id: CerudenRunnerId
    readonly baseUrl?: string
  }) => Promise<CerudenRunnerProbeResult>
  readonly generateColabNotebook: (args: {
    readonly modelId: string
    readonly quantization?: string
  }) => Promise<unknown>
  readonly renderModelsYaml: (args: {
    readonly runnerId: CerudenRunnerId
    readonly baseUrl: string
    readonly modelIds: readonly string[]
  }) => Promise<unknown>
}

export type CerudenHygieneCheck = {
  readonly id: string
  readonly category: string
  readonly label: string
  readonly status: 'pass' | 'warn' | 'fail'
  readonly detail: string
  readonly locations?: readonly string[]
  readonly remediation?: string
}

export type CerudenHygieneAuditResult = {
  readonly target?: string
  readonly scannedFiles?: number
  readonly score: number
  readonly counts: { readonly pass: number; readonly warn: number; readonly fail: number }
  readonly checks: readonly CerudenHygieneCheck[]
  readonly note?: string
}

export type CerudenHygieneBridge = {
  readonly runAudit: (args: {
    readonly workspacePath: string
  }) => Promise<CerudenHygieneAuditResult>
  readonly exportSarif: (args: { readonly workspacePath: string }) => Promise<unknown>
}

export const FALLBACK_CERUDEN_RUNNERS: readonly CerudenRunnerCatalogEntry[] = [
  {
    id: 'ollama',
    name: 'Ollama',
    defaultBaseUrl: 'http://127.0.0.1:11434/v1',
    summary: 'Local OpenAI-compatible daemon with /api/tags discovery.'
  },
  {
    id: 'lmstudio',
    name: 'LM Studio',
    defaultBaseUrl: 'http://127.0.0.1:1234/v1',
    summary: 'Desktop & headless lms runner with LM Link support.'
  },
  {
    id: 'vllm',
    name: 'vLLM',
    defaultBaseUrl: 'http://127.0.0.1:8000/v1',
    summary: 'High-throughput OpenAI-compatible GPU inference server.'
  },
  {
    id: 'llama-cpp',
    name: 'llama.cpp',
    defaultBaseUrl: 'http://127.0.0.1:8080/v1',
    summary: 'Lightweight llama-server for quantized GGUF models.'
  }
]

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function readCerudenSubApi(key: 'runners' | 'hygiene' | 'cloud'): Record<string, unknown> | null {
  const api: unknown = typeof window !== 'undefined' ? window.api?.cerudenTools : undefined
  if (!isRecord(api)) {
    return null
  }
  const sub: unknown = Reflect.get(api, key)
  return isRecord(sub) ? sub : null
}

export function hasCerudenBridge(): boolean {
  const api: unknown = typeof window !== 'undefined' ? window.api?.cerudenTools : undefined
  return isRecord(api)
}

export function getCerudenRunnersApi(): CerudenRunnersBridge | null {
  const sub = readCerudenSubApi('runners')
  if (
    !sub ||
    typeof sub.listCatalog !== 'function' ||
    typeof sub.probe !== 'function' ||
    typeof sub.generateColabNotebook !== 'function' ||
    typeof sub.renderModelsYaml !== 'function'
  ) {
    return null
  }
  return sub as CerudenRunnersBridge
}

export function getCerudenHygieneApi(): CerudenHygieneBridge | null {
  const sub = readCerudenSubApi('hygiene')
  if (!sub || typeof sub.runAudit !== 'function' || typeof sub.exportSarif !== 'function') {
    return null
  }
  return sub as CerudenHygieneBridge
}

export function extractYamlPayload(result: unknown): string {
  if (typeof result === 'string') {
    return result
  }
  if (isRecord(result)) {
    if (typeof result.modelsYaml === 'string') {
      return result.modelsYaml
    }
    if (typeof result.yaml === 'string') {
      return result.yaml
    }
  }
  return JSON.stringify(result, null, 2)
}

export function extractNotebookPayload(
  result: unknown,
  modelId: string
): {
  readonly filename: string
  readonly json: string
} {
  const safeSlug = modelId.replaceAll(/[^a-zA-Z0-9._-]+/g, '-').slice(0, 48) || 'open-weight'
  const fallbackName = `ceruden-colab-l4-${safeSlug}.ipynb`
  if (typeof result === 'string') {
    return { filename: fallbackName, json: result }
  }
  if (isRecord(result)) {
    const filename =
      typeof result.filename === 'string' && result.filename.trim() ? result.filename : fallbackName
    if (typeof result.notebookJson === 'string') {
      return { filename, json: result.notebookJson }
    }
    if (typeof result.content === 'string') {
      return { filename, json: result.content }
    }
    if (isRecord(result.notebook)) {
      return { filename, json: JSON.stringify(result.notebook, null, 2) }
    }
  }
  return { filename: fallbackName, json: JSON.stringify(result, null, 2) }
}

export function extractSarifPayload(result: unknown): {
  readonly filename: string
  readonly json: string
  readonly savedPath?: string
} {
  if (typeof result === 'string') {
    return { filename: 'ceruden-hygiene.sarif.json', json: result }
  }
  if (isRecord(result)) {
    const savedPath = typeof result.savedPath === 'string' ? result.savedPath : undefined
    const json =
      typeof result.sarifJson === 'string'
        ? result.sarifJson
        : typeof result.content === 'string'
          ? result.content
          : JSON.stringify(result.sarif ?? result, null, 2)
    return { filename: 'ceruden-hygiene.sarif.json', json, savedPath }
  }
  return { filename: 'ceruden-hygiene.sarif.json', json: JSON.stringify(result, null, 2) }
}

export function triggerJsonDownload(filename: string, content: string): void {
  if (typeof document === 'undefined' || typeof URL.createObjectURL !== 'function') {
    return
  }
  const blob = new Blob([content], { type: 'application/json;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  link.remove()
  URL.revokeObjectURL(url)
}

export function formatBridgeError(error: unknown, fallback: string): string {
  return error instanceof Error && error.message.trim() ? error.message : fallback
}

export async function copyClipboardText(text: string): Promise<boolean> {
  if (typeof navigator === 'undefined' || !navigator.clipboard) {
    return false
  }
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    return false
  }
}
