export const FREE_STARTER_AGENT = 'opencode' as const

/** OpenCode Zen free no-account model supported by Ceruden's OpenCode catalog. */
export const FREE_STARTER_MODEL = 'opencode/big-pickle' as const

export const FREE_STARTER_MODEL_LABEL = 'OpenCode Zen (free)' as const

export type FreeStarterErrorCode =
  | 'offline'
  | 'unsupported_platform'
  | 'cancelled'
  | 'install_failed'

export type FreeStarterConfigAction = 'created' | 'updated' | 'preserved'

export type FreeStarterSetupResult =
  | {
      ok: true
      agent: typeof FREE_STARTER_AGENT
      model: string
      installedNow: boolean
      source: 'external' | 'managed'
      configAction: FreeStarterConfigAction
      agents: string[]
    }
  | {
      ok: false
      code: FreeStarterErrorCode
      message: string
      retryable: boolean
    }
