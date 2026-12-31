// Adapted from can1357/oh-my-pi (MIT, see resources/licenses/oh-my-pi/LICENSE)
// and Ceruden design, hygiene, and open-weight runner modules.

export type LocalRunnerId = 'ollama' | 'lmstudio' | 'vllm' | 'llama-cpp'

export type LocalModelRole =
  | 'default'
  | 'smol'
  | 'slow'
  | 'plan'
  | 'commit'
  | 'vision'
  | 'task'
  | 'advisor'
  | 'tiny'

export type GpuNotebookRunnerId = 'lmstudio' | 'ollama'

export const LOCAL_MODEL_ROLES: readonly LocalModelRole[] = [
  'default',
  'smol',
  'slow',
  'plan',
  'commit',
  'vision',
  'task',
  'advisor',
  'tiny'
]

export type LocalRunnerSpec = {
  readonly id: LocalRunnerId
  readonly name: string
  readonly shortName: string
  readonly defaultBaseUrl: string
  readonly probePath: string
  readonly defaultPort: number
  readonly docsUrl: string
  readonly api: 'openai-completions'
  readonly discoveryType: 'ollama' | 'lm-studio' | 'openai-models-list' | 'llama.cpp'
  readonly endpointType: 'ollama' | 'lm-studio' | 'vllm' | 'llama.cpp'
  readonly defaultApiKeyEnvVar: string
  readonly supportsRemoteBridge: boolean
  readonly summary: string
  readonly notes: readonly string[]
}

export const LOCAL_RUNNERS: readonly LocalRunnerSpec[] = [
  {
    id: 'ollama',
    name: 'Ollama',
    shortName: 'Ollama',
    defaultBaseUrl: 'http://127.0.0.1:11434/v1',
    probePath: '/api/tags',
    defaultPort: 11434,
    docsUrl: 'https://ollama.com',
    api: 'openai-completions',
    discoveryType: 'ollama',
    endpointType: 'ollama',
    defaultApiKeyEnvVar: 'OLLAMA_API_KEY',
    supportsRemoteBridge: false,
    summary:
      'Local open-weight model runner with /api/tags discovery and an OpenAI-compatible /v1 endpoint.',
    notes: [
      'Start the daemon with `ollama serve` (listens on 127.0.0.1:11434 by default).',
      'Pull a model with `ollama pull <model-id>`; for remote GPU hosts, connect over SSH port-forwarding or a private tailnet.'
    ]
  },
  {
    id: 'lmstudio',
    name: 'LM Studio',
    shortName: 'LM Studio',
    defaultBaseUrl: 'http://127.0.0.1:1234/v1',
    probePath: '/v1/models',
    defaultPort: 1234,
    docsUrl: 'https://lmstudio.ai',
    api: 'openai-completions',
    discoveryType: 'lm-studio',
    endpointType: 'lm-studio',
    defaultApiKeyEnvVar: 'LMSTUDIO_API_KEY',
    supportsRemoteBridge: true,
    summary:
      'Desktop and headless (`lms`) runner with an OpenAI-compatible /v1 endpoint and LM Link remote bridge.',
    notes: [
      'Start the local server with `lms server start` (or in the LM Studio app) to expose http://127.0.0.1:1234/v1.',
      'Supports LM Link to bridge a remote GPU machine into your local LM Studio endpoint without opening public ports.'
    ]
  },
  {
    id: 'vllm',
    name: 'vLLM',
    shortName: 'vLLM',
    defaultBaseUrl: 'http://127.0.0.1:8000/v1',
    probePath: '/v1/models',
    defaultPort: 8000,
    docsUrl: 'https://docs.vllm.ai',
    api: 'openai-completions',
    discoveryType: 'openai-models-list',
    endpointType: 'vllm',
    defaultApiKeyEnvVar: 'VLLM_API_KEY',
    supportsRemoteBridge: false,
    summary:
      'High-throughput OpenAI-compatible inference server for local or GPU-hosted open-weight models.',
    notes: [
      'Start locally with `vllm serve <model-id> --host 127.0.0.1 --port 8000`.',
      'When serving beyond loopback, enable bearer auth on the server and export VLLM_API_KEY in your shell.'
    ]
  },
  {
    id: 'llama-cpp',
    name: 'llama.cpp',
    shortName: 'llama.cpp',
    defaultBaseUrl: 'http://127.0.0.1:8080/v1',
    probePath: '/v1/models',
    defaultPort: 8080,
    docsUrl: 'https://github.com/ggml-org/llama.cpp',
    api: 'openai-completions',
    discoveryType: 'llama.cpp',
    endpointType: 'llama.cpp',
    defaultApiKeyEnvVar: 'LLAMA_CPP_API_KEY',
    supportsRemoteBridge: false,
    summary:
      'Lightweight `llama-server` for quantized GGUF open-weight models with an OpenAI-compatible /v1 endpoint.',
    notes: [
      'Start locally with `llama-server -m <model-file.gguf> --host 127.0.0.1 --port 8080`.',
      'Keep the server bound to 127.0.0.1 unless placed behind an authenticated tunnel or reverse proxy.'
    ]
  }
]
