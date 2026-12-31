import { basename } from 'node:path'
import { RuntimeClientError } from '../../runtime/connection/types'

// A packaged launcher and a shared tool process publish CERUDEN_CLI_COMMAND as their executable's path.
function compatibilityCommand(
  raw: string | undefined
): 'ceru' | 'ceruden-ide' | 'ceruden-dev' | undefined {
  const name = basename((raw ?? '').trim().replaceAll('\\', '/'))
    .replace(/\.(exe|cmd)$/i, '')
    .toLowerCase()
  if (name === 'ceru' || name === 'ceruden') {
    return 'ceru'
  }
  return name === 'ceruden-ide' || name === 'ceruden-dev' ? name : undefined
}

export function resolveCompatibilityCliCommand(): 'ceru' | 'ceruden-ide' | 'ceruden-dev' {
  return compatibilityCommand(process.env.CERUDEN_CLI_COMMAND) ?? 'ceru'
}

export function resolvePackagedWindowsCompatibilityCommand(): 'ceru' | 'ceruden-ide' | undefined {
  if (process.env.CERUDEN_WINDOWS_PACKAGED_CLI_LAUNCHER !== '1') {
    return undefined
  }
  const command = compatibilityCommand(process.env.CERUDEN_CLI_COMMAND)
  if (command === 'ceru' || command === 'ceruden-ide') {
    return command
  }
  throw new RuntimeClientError(
    'invalid_argument',
    'The packaged Ceruden launcher did not provide a valid resume command. No question was created.'
  )
}

export async function flushOrchestrationStdout(): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    process.stdout.write('', (error) => {
      if (error) {
        reject(error)
      } else {
        resolve()
      }
    })
  })
}

export function isDevCliInvocation(): boolean {
  return (
    process.env.CERUDEN_DEV_CLI_INVOCATION === '1' ||
    (process.env.CERUDEN_USER_DATA_PATH?.includes('ceruden-dev') ?? false)
  )
}

// Older Linux packages installed the app CLI as `ceruden-ide`, while
// Ceruden terminals advertise their shim via CERUDEN_CLI_COMMAND, dev launchers are `ceruden-dev`, and
// SSH/headless Node CLIs stay `ceruden`.
export function resolveInvokedCliCommand(): string {
  if (process.platform !== 'linux') {
    return 'ceru'
  }
  const configured = process.env.CERUDEN_CLI_COMMAND?.trim()
  if (configured) {
    const name = basename(configured)
    return name === 'ceruden' ? 'ceru' : name
  }
  return isDevCliInvocation() ? 'ceruden-dev' : 'ceru'
}

// Command lines only: leaves `name:ceruden`, paths, `ceruden://`, `ceruden-ide` and quoted `ceruden` names intact.
const CLI_COMMAND_WORD = /(^|[\s`(])(?:ceru|ceruden)(?=\s|$)/gm
// Skip whole quoted flag values (e.g. `--environment 'run ceru dev'`) so no alternative rewrites inside them.
const NEXT_STEP_CLI_COMMAND_SEGMENT =
  /((?:^|[\s(`])--?[a-zA-Z0-9][-\w]*[=\s](?:'(?:[^']|'\\'')*'|"(?:[^"\\]|\\.)*"))|(^|[`$']\s*|\b(?:Run|run)\s+)(?:ceru|ceruden)(?=\s|$)/gm

export function withInvokedCliCommand(text: string): string {
  const command = resolveInvokedCliCommand()
  return text.replace(CLI_COMMAND_WORD, (_match, prefix: string) => `${prefix}${command}`)
}

export function withInvokedCliCommandInNextStep(text: string): string {
  const command = resolveInvokedCliCommand()
  return text.replace(
    NEXT_STEP_CLI_COMMAND_SEGMENT,
    (match, flagValue: string | undefined, prefix: string | undefined) =>
      flagValue !== undefined ? match : `${prefix ?? ''}${command}`
  )
}

export function withInvokedCliCommandInErrorData(data: unknown): unknown {
  if (!data || typeof data !== 'object' || !('nextSteps' in data)) {
    return data
  }
  const rawSteps = (data as { nextSteps?: unknown }).nextSteps
  if (!Array.isArray(rawSteps)) {
    return data
  }
  return {
    ...data,
    nextSteps: rawSteps.map((step) =>
      typeof step === 'string' ? withInvokedCliCommandInNextStep(step) : step
    )
  }
}
