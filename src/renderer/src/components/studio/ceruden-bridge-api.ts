import type { FileWriteResult } from '../../../../shared/file-write/file-write-disk-precondition'

export type CerudenStudioBridgeApi = {
  readSource?: (args: {
    workspacePath: string
    filePath: string
  }) => Promise<{ relativePath: string; content: string }>
  /** Refused when the file no longer holds `expected`, so newer edits are never replaced. */
  writeSource?: (args: {
    workspacePath: string
    filePath: string
    expected: string
    content: string
  }) => Promise<FileWriteResult>
  saveDesignRules?: (args: {
    workspacePath: string
    rulesMarkdown: string
  }) => Promise<{ path: string; bytesWritten: number }>
}

export type CerudenCanvasBridgeApi = {
  promoteToVite?: (args: {
    targetDir: string
    projectName: string
    html: string
    css?: string
  }) => Promise<{ projectDir: string; filesWritten: readonly string[] }>
}

type ExtendedCerudenWindowApi = {
  cerudenTools?: {
    studio?: CerudenStudioBridgeApi
    canvas?: CerudenCanvasBridgeApi
  }
}

export function getCerudenStudioApi(): CerudenStudioBridgeApi | undefined {
  if (typeof window === 'undefined') {
    return undefined
  }
  const api: ExtendedCerudenWindowApi | undefined = window.api
  return api?.cerudenTools?.studio
}

export function getCerudenCanvasApi(): CerudenCanvasBridgeApi | undefined {
  if (typeof window === 'undefined') {
    return undefined
  }
  const api: ExtendedCerudenWindowApi | undefined = window.api
  return api?.cerudenTools?.canvas
}
