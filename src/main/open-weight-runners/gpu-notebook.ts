// Adapted from can1357/oh-my-pi (MIT, see resources/licenses/oh-my-pi/LICENSE)
// and Ceruden design, hygiene, and open-weight runner modules.

import type { GpuNotebookRunnerId, LocalModelRole } from './catalog'
import {
  buildConfigMarkdownCell,
  buildInstallAndBridgeCells,
  buildLoadAndStatusCells,
  buildVramCheckCell,
  makeMarkdownCell
} from './gpu-notebook-cells'
import { buildLocalRunnerModelsYaml } from './models-yaml'
import {
  DEFAULT_GPU_NOTEBOOK_MIN_VRAM_GB,
  LOCAL_RUNNER_MAP,
  MAX_GPU_NOTEBOOK_VRAM_GB,
  MIN_GPU_NOTEBOOK_VRAM_GB,
  NOTEBOOK_MODEL_ID_RE,
  NOTEBOOK_MODEL_PLACEHOLDER,
  NOTEBOOK_YAML_SENTINEL_MODEL_ID,
  safeInt
} from './validation'

export type GenericGpuNotebookOptions = {
  readonly runner?: GpuNotebookRunnerId
  readonly modelId?: string
  readonly minVramGb?: number
  readonly baseUrl?: string
  readonly providerId?: string
  readonly role?: LocalModelRole
  readonly contextWindow?: number
  readonly maxTokens?: number
  readonly apiKeyEnvVar?: string
}

export function buildGenericGpuNotebook(
  options?: GenericGpuNotebookOptions
): Record<string, unknown> {
  const runner: GpuNotebookRunnerId = options?.runner === undefined ? 'lmstudio' : options.runner
  if (runner !== 'lmstudio' && runner !== 'ollama') {
    throw new Error('Unsupported GPU notebook runner: expected lmstudio or ollama.')
  }
  const spec = LOCAL_RUNNER_MAP.get(runner)!

  const minVramGb = safeInt(
    options?.minVramGb,
    DEFAULT_GPU_NOTEBOOK_MIN_VRAM_GB,
    MIN_GPU_NOTEBOOK_VRAM_GB,
    MAX_GPU_NOTEBOOK_VRAM_GB
  )
  const minVramMib = minVramGb * 1024

  let suppliedModelId: string | undefined
  if (options?.modelId !== undefined) {
    if (typeof options.modelId !== 'string' || !NOTEBOOK_MODEL_ID_RE.test(options.modelId)) {
      throw new Error(
        'Invalid modelId: must match ^[a-zA-Z0-9][a-zA-Z0-9._:/-]{0,127}$ with no whitespace or quotes.'
      )
    }
    suppliedModelId = options.modelId
  }

  const displayModelId = suppliedModelId ?? NOTEBOOK_MODEL_PLACEHOLDER
  const configResult = buildLocalRunnerModelsYaml({
    runner,
    providerId: options?.providerId,
    baseUrl: options?.baseUrl,
    modelId: suppliedModelId ?? NOTEBOOK_YAML_SENTINEL_MODEL_ID,
    contextWindow: options?.contextWindow,
    maxTokens: options?.maxTokens,
    apiKeyEnvVar: options?.apiKeyEnvVar,
    role: options?.role
  })

  const overviewCell = makeMarkdownCell('ceruden-gpu-01-overview', [
    `# Ceruden Remote GPU Runner — ${spec.name}`,
    '',
    'Use this notebook to serve a **user-chosen standard open-weight coding or design model** on a remote GPU runtime (for example, a Google Colab L4 24 GB instance or a similar CUDA host) and connect it to `omp`.',
    '',
    '| Setting | Value |',
    '| --- | --- |',
    `| Runner | ${spec.name} (\`${spec.id}\`) |`,
    `| Minimum VRAM pre-check | ${minVramGb} GiB (${minVramMib} MiB) |`,
    `| Model ID | \`${displayModelId}\` |`,
    `| Client base URL | \`${configResult.baseUrl}\` |`,
    '',
    '> **Reminder — stop your runtime when finished:** When your coding or design session ends, **disconnect and delete the runtime** (e.g., *Runtime -> Disconnect and delete runtime* in Colab) so GPU compute units are not wasted while idle.',
    '>',
    '> **No embedded secrets:** This notebook contains no tokens, passwords, or API keys. Authenticate interactively or supply environment variables only at runtime.'
  ])

  const vramCheckCell = buildVramCheckCell(minVramGb)
  const [installCell, bridgeCell] = buildInstallAndBridgeCells(runner)
  const [loadModelCell, statusCell] = buildLoadAndStatusCells(runner, displayModelId)
  const configCell = buildConfigMarkdownCell(configResult, suppliedModelId)

  return {
    nbformat: 4,
    nbformat_minor: 5,
    metadata: {
      kernelspec: {
        display_name: 'Python 3',
        language: 'python',
        name: 'python3'
      },
      language_info: {
        name: 'python',
        version: '3.11'
      },
      ceruden: {
        runner: spec.id,
        minVramGb,
        generatedBy: 'ceruden-harness-fleet'
      }
    },
    cells: [
      overviewCell,
      vramCheckCell,
      installCell,
      bridgeCell,
      loadModelCell,
      statusCell,
      configCell
    ]
  }
}
