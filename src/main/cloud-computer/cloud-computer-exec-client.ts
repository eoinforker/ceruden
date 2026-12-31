export type CloudComputerCommandResult = {
  exitCode?: number | null
  stdout?: string | null
  stderr?: string | null
  timedOut?: boolean | null
}

/** Minimal remote file-upload + command-execution interface shared by all cloud computer providers. */
export type CloudComputerExecClient = {
  upload(
    sandboxId: string,
    remotePath: string,
    bytes: Uint8Array,
    signal?: AbortSignal
  ): Promise<void>
  run(
    sandboxId: string,
    args: { command: string; env?: Record<string, string>; timeoutSeconds?: number },
    signal?: AbortSignal
  ): Promise<CloudComputerCommandResult>
}
