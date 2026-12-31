// Clean-room MIT IPC contract for Ceruden desktop tools (Tailscale, Share, Design, Runners, Hygiene, Studio, Canvas, Cloud).
import type { FileWriteResult } from '../../../shared/file-write/file-write-disk-precondition'
import type {
  CerudenCloudCreateSandboxArgs,
  CerudenCloudProvider,
  CerudenCloudSandbox,
  CerudenCloudStatus
} from '../../../shared/cloud-sandbox'

export type {
  CerudenCloudCreateSandboxArgs,
  CerudenCloudProvider,
  CerudenCloudSandbox,
  CerudenCloudStatus
}

export type CerudenTailscaleConnectionState = 'connected' | 'stopped' | 'not-installed' | 'error'

export type CerudenTailscaleStatus = {
  readonly state: CerudenTailscaleConnectionState
  readonly binaryFound: boolean
  readonly daemonRunning: boolean
  readonly serving: boolean
  readonly httpsServeEnabled: boolean | null
  readonly magicDnsName: string | null
  readonly tailnetIpv4Addresses: readonly string[]
  readonly httpsUrl: string | null
  readonly localHost: string | null
  readonly localPort: number | null
  readonly servePort: number | null
  readonly defaultPort: number
  readonly error?: string
}

export type CerudenTailscaleStartArgs = {
  readonly port?: number
  readonly targetHost?: string
  readonly servePort?: number
}

export type CerudenTailscaleStopResult = {
  readonly stopped: boolean
  readonly status: CerudenTailscaleStatus
}

export type CerudenShoulderScope = 'read-only' | 'guided'

export type CerudenShoulderSessionSummary = {
  readonly id: string
  readonly label: string
  readonly scope: CerudenShoulderScope
  readonly url: string
  readonly createdAt: number
  readonly expiresAt: number
  readonly auditCount: number
}

export type CerudenShoulderCreateArgs = {
  readonly scope: CerudenShoulderScope
  readonly ttlMinutes: number
  readonly label?: string
}

export type CerudenShoulderCreateResult = {
  readonly session: CerudenShoulderSessionSummary
  readonly baseUrl: string
}

export type CerudenShoulderRevokeResult = {
  readonly revoked: boolean
  readonly serverStopped: boolean
}

export type CerudenShoulderAuditItem = {
  readonly sessionId: string
  readonly sessionLabel: string
  readonly seq: number
  readonly at: string
  readonly role: 'read' | 'write'
  readonly tokenId: string
  readonly method: string
  readonly path: string
  readonly action: string
  readonly status: number
  readonly detail?: string
}

export type CerudenDesignAuditArgs = { readonly workspacePath: string }

export type CerudenDesignAuditIssue = {
  readonly severity: 'error' | 'warning'
  readonly code:
    | 'invalid_hex'
    | 'broken_alias'
    | 'alias_cycle'
    | 'contrast_fail'
    | 'duplicate_value'
  readonly path: string
  readonly message: string
}

export type CerudenDesignAuditContrastCheck = {
  readonly label: string
  readonly foreground: string
  readonly background: string
  readonly ratio: number
  readonly pass: boolean
  readonly aaLarge?: boolean
  readonly aaaNormal?: boolean
  readonly suggestedFg?: string
  readonly inferred?: boolean
}

export type CerudenDesignAuditSummary = {
  readonly workspacePath: string
  readonly scannedFiles: number
  readonly sourceFiles: readonly string[]
  readonly tokenCount: number
  readonly groups: {
    readonly color: number
    readonly spacing: number
    readonly radius: number
    readonly fontSize: number
    readonly fontFamily: number
    readonly shadow: number
  }
  readonly valid: boolean
  readonly contrastSummary: {
    readonly total: number
    readonly aaPass: number
    readonly aaFail: number
    readonly aaaPass: number
  }
  readonly contrastChecks: readonly CerudenDesignAuditContrastCheck[]
  readonly issues: readonly CerudenDesignAuditIssue[]
}

export type CerudenRunnerEntry = {
  readonly id: string
  readonly name: string
  readonly shortName: string
  readonly defaultBaseUrl: string
  readonly probePath: string
  readonly defaultPort: number
  readonly docsUrl: string
  readonly api: 'openai-completions'
  readonly endpointType: string
  readonly defaultApiKeyEnvVar: string
  readonly supportsRemoteBridge: boolean
  readonly summary: string
  readonly notes: readonly string[]
}

export type CerudenRunnerProbeResult = {
  readonly id: string
  readonly name: string
  readonly baseUrl: string
  readonly probeUrl: string
  readonly reachable: boolean
  readonly statusCode?: number
  readonly latencyMs: number
  readonly models: readonly string[]
  readonly error?: string
}

export type CerudenHygieneAuditCheck = {
  readonly id: string
  readonly category: 'secrets' | 'licenses' | 'metadata' | 'headers' | 'brand-tokens'
  readonly label: string
  readonly status: 'pass' | 'warn' | 'fail'
  readonly detail: string
  readonly locations?: readonly string[]
  readonly remediation?: string
}

export type CerudenHygieneAuditSummary = {
  readonly workspacePath: string
  readonly target: string
  readonly scannedFiles: number
  readonly truncated: boolean
  readonly score: number
  readonly counts: { readonly pass: number; readonly warn: number; readonly fail: number }
  readonly checks: readonly CerudenHygieneAuditCheck[]
  readonly designSignals?: {
    readonly scannedFiles: number
    readonly cssTokenCount: number
    readonly rawHexDriftCount: number
    readonly baselineJuryComposite: number
  }
  readonly note?: string
  readonly markdown: string
}

export type CerudenToolsApi = {
  tailscale: {
    getStatus: () => Promise<CerudenTailscaleStatus>
    start: (args?: CerudenTailscaleStartArgs) => Promise<CerudenTailscaleStatus>
    stop: () => Promise<CerudenTailscaleStopResult>
  }
  shoulder: {
    listSessions: () => Promise<CerudenShoulderSessionSummary[]>
    createSession: (args: CerudenShoulderCreateArgs) => Promise<CerudenShoulderCreateResult>
    revokeSession: (id: string) => Promise<CerudenShoulderRevokeResult>
    getAuditLog: () => Promise<CerudenShoulderAuditItem[]>
  }
  runDesignAudit: (args: CerudenDesignAuditArgs) => Promise<CerudenDesignAuditSummary>
  runners: {
    listCatalog: () => Promise<CerudenRunnerEntry[]>
    probe: (args: { id: string; baseUrl?: string }) => Promise<CerudenRunnerProbeResult>
    generateColabNotebook: (args: {
      modelId: string
      quantization?: string
    }) => Promise<{ filename: string; notebookJson: string }>
    renderModelsYaml: (args: {
      runnerId: string
      baseUrl: string
      modelIds: readonly string[]
    }) => Promise<{ yaml: string }>
  }
  hygiene: {
    runAudit: (args: { workspacePath: string }) => Promise<CerudenHygieneAuditSummary>
    exportSarif: (args: {
      workspacePath: string
    }) => Promise<{ sarifJson: string; findingCount: number }>
  }
  studio: {
    readSource: (args: {
      workspacePath: string
      filePath: string
    }) => Promise<{ relativePath: string; content: string }>
    /** Refused when the file no longer holds `expected`, so newer edits are never replaced. */
    writeSource: (args: {
      workspacePath: string
      filePath: string
      expected: string
      content: string
    }) => Promise<FileWriteResult>
    saveDesignRules: (args: {
      workspacePath: string
      rulesMarkdown: string
    }) => Promise<{ path: string; bytesWritten: number }>
  }
  canvas: {
    promoteToVite: (args: {
      targetDir: string
      projectName: string
      html: string
      css?: string
    }) => Promise<{ projectDir: string; filesWritten: readonly string[] }>
  }
  cloud: {
    getStatus: () => Promise<CerudenCloudStatus>
    createSandbox: (args: {
      name: string
      repoUrl?: string
      region?: string
      provider?: CerudenCloudProvider
    }) => Promise<CerudenCloudSandbox>
    stopSandbox: (id: string) => Promise<{ stopped: boolean }>
  }
}
