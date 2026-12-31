// Adapted from can1357/oh-my-pi (MIT, see resources/licenses/oh-my-pi/LICENSE)
// and Ceruden design, hygiene, and open-weight runner modules.

import { sanitizeDesignUrl } from '../design-audit/design-engine'
import { LOCAL_MODEL_ROLES, type LocalRunnerId, type LocalModelRole } from './catalog'
import {
  hasAsciiControlChars,
  AWS_ACCESS_KEY_ID_RE,
  DEFAULT_RUNNER_CONTEXT_WINDOW,
  DEFAULT_RUNNER_MAX_TOKENS,
  FORBIDDEN_PROVIDER_KEYS,
  formatYamlSafeScalar,
  isLocalRunnerId,
  isLoopbackRunnerUrl,
  isLocalModelRole,
  LOCAL_RUNNER_ENV_VAR_RE,
  LOCAL_RUNNER_MAP,
  LOCAL_RUNNER_MODEL_ID_RE,
  LOCAL_RUNNER_PROVIDER_ID_RE,
  MAX_RUNNER_CONTEXT_WINDOW,
  MAX_RUNNER_MAX_TOKENS,
  MIN_RUNNER_CONTEXT_WINDOW,
  MIN_RUNNER_MAX_TOKENS,
  safeInt,
  sanitizeLocalModelName
} from './validation'

export type LocalRunnerConfigInput = {
  readonly runner: LocalRunnerId
  readonly providerId?: string
  readonly baseUrl?: string
  readonly modelId: string
  readonly modelName?: string
  readonly contextWindow?: number
  readonly maxTokens?: number
  readonly apiKeyEnvVar?: string
  readonly role?: LocalModelRole
}

export type LocalRunnerConfigResult = {
  readonly runner: LocalRunnerId
  readonly providerId: string
  readonly modelId: string
  readonly baseUrl: string
  readonly api: 'openai-completions'
  readonly modelsYmlPath: '~/.omp/agent/models.yml'
  readonly configYmlPath: '~/.omp/agent/config.yml'
  readonly modelsYaml: string
  readonly configYamlSnippet: string
  readonly verifyCommand: string
  readonly notes: readonly string[]
}

export function buildLocalRunnerModelsYaml(input: LocalRunnerConfigInput): LocalRunnerConfigResult {
  if (!input || typeof input !== 'object' || !isLocalRunnerId(input.runner)) {
    throw new Error('Unsupported local runner: expected ollama, lmstudio, vllm, or llama-cpp.')
  }
  const spec = LOCAL_RUNNER_MAP.get(input.runner)!

  const providerId = input.providerId === undefined ? spec.id : input.providerId
  if (
    typeof providerId !== 'string' ||
    !LOCAL_RUNNER_PROVIDER_ID_RE.test(providerId) ||
    FORBIDDEN_PROVIDER_KEYS.has(providerId)
  ) {
    throw new Error('Invalid providerId: must match ^[a-z0-9][a-z0-9_-]{0,39}$.')
  }

  const modelId = input.modelId
  if (typeof modelId !== 'string' || !LOCAL_RUNNER_MODEL_ID_RE.test(modelId)) {
    throw new Error(
      'Invalid modelId: must match ^[a-zA-Z0-9][a-zA-Z0-9._:/@-]{0,127}$ with no whitespace or quotes.'
    )
  }

  let baseUrl = spec.defaultBaseUrl
  if (input.baseUrl !== undefined) {
    if (typeof input.baseUrl !== 'string' || hasAsciiControlChars(input.baseUrl)) {
      throw new Error('Invalid baseUrl: must be a single-line http(s) URL.')
    }
    const trimmed = input.baseUrl.trim()
    if (!trimmed || /\s/.test(trimmed) || trimmed.includes('\\')) {
      throw new Error('Invalid baseUrl: must be a non-empty http(s) URL without whitespace.')
    }
    const sanitized = sanitizeDesignUrl(trimmed).replace(/\/+$/, '')
    if (!sanitized || hasAsciiControlChars(sanitized) || /[\s"'#?\\]/.test(sanitized)) {
      throw new Error('Invalid baseUrl: must be a valid http(s) URL.')
    }
    baseUrl = sanitized
  }

  const isLoopback = isLoopbackRunnerUrl(baseUrl)
  let apiKeyValue: string
  if (input.apiKeyEnvVar !== undefined) {
    if (
      typeof input.apiKeyEnvVar !== 'string' ||
      !LOCAL_RUNNER_ENV_VAR_RE.test(input.apiKeyEnvVar) ||
      AWS_ACCESS_KEY_ID_RE.test(input.apiKeyEnvVar)
    ) {
      throw new Error(
        'Invalid apiKeyEnvVar: pass an environment variable name matching ^[A-Z][A-Z0-9_]{1,63}$, not a raw secret.'
      )
    }
    apiKeyValue = input.apiKeyEnvVar
  } else {
    apiKeyValue = isLoopback ? 'dummy' : spec.defaultApiKeyEnvVar
  }

  const role: LocalModelRole = input.role === undefined ? 'default' : input.role
  if (!isLocalModelRole(role)) {
    throw new Error(`Invalid model role: expected one of ${LOCAL_MODEL_ROLES.join(', ')}.`)
  }

  const contextWindow = safeInt(
    input.contextWindow,
    DEFAULT_RUNNER_CONTEXT_WINDOW,
    MIN_RUNNER_CONTEXT_WINDOW,
    MAX_RUNNER_CONTEXT_WINDOW
  )
  const maxTokens = safeInt(
    input.maxTokens,
    DEFAULT_RUNNER_MAX_TOKENS,
    MIN_RUNNER_MAX_TOKENS,
    MAX_RUNNER_MAX_TOKENS
  )
  const modelName = sanitizeLocalModelName(input.modelName, modelId)

  const yamlProviderKey = formatYamlSafeScalar(providerId)
  const yamlBaseUrl = formatYamlSafeScalar(baseUrl)
  const yamlApiKey = formatYamlSafeScalar(apiKeyValue)
  const yamlModelId = formatYamlSafeScalar(modelId)
  const yamlModelSelector = formatYamlSafeScalar(`${providerId}/${modelId}`)

  const modelsYaml = [
    'providers:',
    `  ${yamlProviderKey}:`,
    `    type: ${spec.endpointType}`,
    `    baseUrl: ${yamlBaseUrl}`,
    '    api: openai-completions',
    `    apiKey: ${yamlApiKey}`,
    '    models:',
    `      - id: ${yamlModelId}`,
    `        name: ${JSON.stringify(modelName)}`,
    `        contextWindow: ${contextWindow}`,
    `        maxTokens: ${maxTokens}`,
    ''
  ].join('\n')

  const configYamlSnippet = ['modelRoles:', `  ${role}: ${yamlModelSelector}`, ''].join('\n')
  const verifyCommand = `omp models ${providerId}`

  const notes: string[] = [...spec.notes]
  if (input.apiKeyEnvVar !== undefined || !isLoopback) {
    notes.push(
      `Export ${apiKeyValue} in your shell before running omp (never paste raw keys into models.yml; if unset, oh-my-pi sends the literal string).`
    )
  } else {
    notes.push(
      'Uses the placeholder "dummy" key for keyless loopback endpoints (you can alternatively replace apiKey with `auth: none`).'
    )
  }
  if (!isLoopback && baseUrl.startsWith('http://')) {
    notes.push(
      'Prefer https://, an SSH port-forward, or a private tailnet when connecting to a non-loopback runner.'
    )
  }
  notes.push(
    `Verify registration with \`${verifyCommand}\` and optionally bind the "${role}" role in config.yml.`
  )

  return {
    runner: spec.id,
    providerId,
    modelId,
    baseUrl,
    api: 'openai-completions',
    modelsYmlPath: '~/.omp/agent/models.yml',
    configYmlPath: '~/.omp/agent/config.yml',
    modelsYaml,
    configYamlSnippet,
    verifyCommand,
    notes
  }
}
