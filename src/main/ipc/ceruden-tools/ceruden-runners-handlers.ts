// Clean-room MIT IPC handlers for Ceruden open-weight local/remote model runners.
import type {
  CerudenRunnerEntry,
  CerudenRunnerProbeResult
} from '../../../preload/api/ceruden-tools/ceruden-tools-api'
import {
  LOCAL_RUNNERS,
  buildGenericGpuNotebook,
  buildLocalRunnerModelsYaml,
  isLocalRunnerId,
  probeLocalRunners,
  type LocalRunnerFetchFn
} from '../../open-weight-runners/open-weight-runners'
import type { IpcHandleRegistrar } from '../lazy-ipc-handle-group'

const QUANTIZATION_RE = /^[a-zA-Z0-9._-]{1,32}$/
const MAX_RENDER_MODELS = 32

export type CerudenRunnersHandlerOptions = {
  readonly fetchFn?: LocalRunnerFetchFn
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function listCatalog(): CerudenRunnerEntry[] {
  return LOCAL_RUNNERS.map((spec) => ({
    id: spec.id,
    name: spec.name,
    shortName: spec.shortName,
    defaultBaseUrl: spec.defaultBaseUrl,
    probePath: spec.probePath,
    defaultPort: spec.defaultPort,
    docsUrl: spec.docsUrl,
    api: spec.api,
    endpointType: spec.endpointType,
    defaultApiKeyEnvVar: spec.defaultApiKeyEnvVar,
    supportsRemoteBridge: spec.supportsRemoteBridge,
    summary: spec.summary,
    notes: [...spec.notes]
  }))
}

async function probeRunner(
  rawArgs: unknown,
  options: CerudenRunnersHandlerOptions
): Promise<CerudenRunnerProbeResult> {
  if (!isRecord(rawArgs) || typeof rawArgs.id !== 'string' || !isLocalRunnerId(rawArgs.id)) {
    throw new Error(
      'Runner probe requires a supported runner id (ollama, lmstudio, vllm, llama-cpp).'
    )
  }
  if (rawArgs.baseUrl !== undefined && typeof rawArgs.baseUrl !== 'string') {
    throw new TypeError('Runner probe baseUrl must be a string.')
  }
  const results = await probeLocalRunners({
    runners: [rawArgs.id],
    ...(rawArgs.baseUrl !== undefined ? { baseUrls: { [rawArgs.id]: rawArgs.baseUrl } } : {}),
    ...(options.fetchFn ? { fetchFn: options.fetchFn } : {})
  })
  const first = results[0]
  if (!first) {
    throw new Error(`No probe result returned for runner "${rawArgs.id}".`)
  }
  return first
}

function generateColabNotebook(rawArgs: unknown): { filename: string; notebookJson: string } {
  if (
    !isRecord(rawArgs) ||
    typeof rawArgs.modelId !== 'string' ||
    rawArgs.modelId.trim().length === 0
  ) {
    throw new Error('Colab notebook generation requires a non-empty modelId string.')
  }
  const modelId = rawArgs.modelId.trim()
  let quantization: string | undefined
  if (rawArgs.quantization !== undefined) {
    if (
      typeof rawArgs.quantization !== 'string' ||
      !QUANTIZATION_RE.test(rawArgs.quantization.trim())
    ) {
      throw new Error('Quantization must match ^[a-zA-Z0-9._-]{1,32}$.')
    }
    quantization = rawArgs.quantization.trim()
  }
  const notebook = buildGenericGpuNotebook({ runner: 'ollama', modelId })
  const metadata = isRecord(notebook.metadata) ? { ...notebook.metadata } : {}
  metadata.ceruden = {
    product: 'Ceruden',
    modelId,
    ...(quantization ? { quantization } : {})
  }
  const slug = modelId
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48)
  const suffix = quantization ? `-${quantization.toLowerCase().replace(/[^a-z0-9]+/g, '-')}` : ''
  return {
    filename: `ceruden-colab-${slug || 'model'}${suffix}.ipynb`,
    notebookJson: `${JSON.stringify({ ...notebook, metadata }, null, 2)}\n`
  }
}

function extractModelBlock(modelsYaml: string): string {
  const marker = '    models:\n'
  const idx = modelsYaml.indexOf(marker)
  if (idx === -1) {
    throw new Error('Failed to render models block for runner YAML.')
  }
  return modelsYaml.slice(idx + marker.length).trimEnd()
}

function renderModelsYaml(rawArgs: unknown): { yaml: string } {
  if (!isRecord(rawArgs)) {
    throw new Error('renderModelsYaml arguments must be an object.')
  }
  if (typeof rawArgs.runnerId !== 'string' || !isLocalRunnerId(rawArgs.runnerId)) {
    throw new Error('Unsupported runnerId: expected ollama, lmstudio, vllm, or llama-cpp.')
  }
  if (typeof rawArgs.baseUrl !== 'string' || rawArgs.baseUrl.trim().length === 0) {
    throw new Error('renderModelsYaml requires a non-empty baseUrl string.')
  }
  if (!Array.isArray(rawArgs.modelIds) || rawArgs.modelIds.length === 0) {
    throw new Error('renderModelsYaml requires at least one modelId.')
  }
  if (rawArgs.modelIds.length > MAX_RENDER_MODELS) {
    throw new Error(`renderModelsYaml accepts at most ${MAX_RENDER_MODELS} models.`)
  }
  const uniqueIds: string[] = []
  for (const item of rawArgs.modelIds) {
    if (typeof item !== 'string' || item.trim().length === 0) {
      throw new TypeError('Each modelId must be a non-empty string.')
    }
    const trimmed = item.trim()
    if (!uniqueIds.includes(trimmed)) {
      uniqueIds.push(trimmed)
    }
  }
  const first = buildLocalRunnerModelsYaml({
    runner: rawArgs.runnerId,
    baseUrl: rawArgs.baseUrl,
    modelId: uniqueIds[0]!
  })
  if (uniqueIds.length === 1) {
    return { yaml: first.modelsYaml }
  }
  const extraBlocks = uniqueIds.slice(1).map((modelId) =>
    extractModelBlock(
      buildLocalRunnerModelsYaml({
        runner: rawArgs.runnerId as typeof first.runner,
        baseUrl: rawArgs.baseUrl as string,
        modelId
      }).modelsYaml
    )
  )
  return { yaml: `${first.modelsYaml.trimEnd()}\n${extraBlocks.join('\n')}\n` }
}

export function registerCerudenRunnersHandlers(
  ipc: IpcHandleRegistrar,
  options: CerudenRunnersHandlerOptions = {}
): void {
  ipc.handle('ceruden-tools:runners:listCatalog', () => listCatalog())
  ipc.handle('ceruden-tools:runners:probe', (_event, rawArgs?: unknown) =>
    probeRunner(rawArgs, options)
  )
  ipc.handle('ceruden-tools:runners:generateColabNotebook', (_event, rawArgs?: unknown) =>
    generateColabNotebook(rawArgs)
  )
  ipc.handle('ceruden-tools:runners:renderModelsYaml', (_event, rawArgs?: unknown) =>
    renderModelsYaml(rawArgs)
  )
}
