// Exit 0 means JSON was printed; read its outcome. Exit 64 is invalid input, 1 is failure without exit proof.
import {
  CERUDEND_CANCEL_MANAGED_STOP_FLAG,
  CERUDEND_COMPLETE_MANAGED_STOP_FLAG,
  CERUDEND_MANAGED_STOP_REQUEST_FILE_FLAG,
  CerudendManagedStopRequestSchema,
  type CerudendManagedStopCancellation,
  type CerudendManagedStopCompletion,
  type CerudendManagedStopRequest
} from '../../../../shared/remote-runtime/cerudend-lifecycle/cerudend-stop-request'
import { cancelCerudendManagedStop } from './cerudend-managed-stop-cancellation'
import { readCerudendCompletedStopReceipt } from './cerudend-completed-stop-receipt'
import { readCerudendManagedStopRequest } from './cerudend-managed-stop-request'
import { ZodError } from 'zod'
import {
  completeCerudendManagedStop,
  type CerudendManagedStopCompletionOptions
} from './cerudend-managed-stop-completion'

export async function runCerudendManagedStopCommand(
  argv: readonly string[],
  options: CerudendManagedStopCompletionOptions = {}
): Promise<CerudendManagedStopCompletion> {
  const request = parseRequestArgument(argv, CERUDEND_COMPLETE_MANAGED_STOP_FLAG)
  const verdict = await completeCerudendManagedStop(request, options)
  const retirement =
    verdict === 'exited' && request.retireIdleDaemon
      ? readCerudendCompletedStopReceipt(request)?.retirement
      : undefined
  const completion: CerudendManagedStopCompletion = {
    ...request,
    kind: 'cerudend_managed_stop_completion',
    verdict,
    receiptPersisted: verdict === 'exited',
    ...(retirement ? { retirement } : {})
  }
  process.stdout.write(`${JSON.stringify(completion)}\n`)
  return completion
}

export function runCerudendManagedStopCancelCommand(
  argv: readonly string[]
): CerudendManagedStopCancellation {
  const request = parseRequestArgument(argv, CERUDEND_CANCEL_MANAGED_STOP_FLAG)
  const cancellation: CerudendManagedStopCancellation = {
    ...request,
    kind: 'cerudend_managed_stop_cancellation',
    outcome: cancelCerudendManagedStop(request)
  }
  process.stdout.write(`${JSON.stringify(cancellation)}\n`)
  return cancellation
}

function parseRequestArgument(argv: readonly string[], flag: string): CerudendManagedStopRequest {
  if (argv[0] !== flag) {
    throw new Error('cerudend_managed_stop_invalid_arguments')
  }
  if (argv[1] === CERUDEND_MANAGED_STOP_REQUEST_FILE_FLAG) {
    if (argv.length !== 3 || !argv[2]) {
      throw new Error('cerudend_managed_stop_invalid_arguments')
    }
    return readCerudendManagedStopRequest(argv[2])
  }
  if (argv.length !== 2 || !argv[1]) {
    throw new Error('cerudend_managed_stop_invalid_arguments')
  }
  return CerudendManagedStopRequestSchema.parse(JSON.parse(argv[1]))
}

export const CERUDEND_MANAGED_STOP_EXIT_VERDICT = 0
export const CERUDEND_MANAGED_STOP_EXIT_FAILED = 1
export const CERUDEND_MANAGED_STOP_EXIT_USAGE = 64

export async function runCerudendManagedStopCommandAndExit(argv: readonly string[]): Promise<void> {
  let code = CERUDEND_MANAGED_STOP_EXIT_VERDICT
  try {
    if (argv[0] === CERUDEND_CANCEL_MANAGED_STOP_FLAG) {
      runCerudendManagedStopCancelCommand(argv)
    } else {
      await runCerudendManagedStopCommand(argv)
    }
  } catch (error) {
    console.error('cerudend: managed stop failed:', error)
    code =
      error instanceof ZodError ||
      error instanceof SyntaxError ||
      (error instanceof Error && error.message === 'cerudend_managed_stop_invalid_arguments')
        ? CERUDEND_MANAGED_STOP_EXIT_USAGE
        : CERUDEND_MANAGED_STOP_EXIT_FAILED
  }
  // Drain stdout before exit: callers read the result to EOF.
  process.stdout.write('', () => process.exit(code))
}
