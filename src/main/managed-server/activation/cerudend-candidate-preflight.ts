import { errorMessage } from '../../../shared/errors/error-message'
import {
  CerudendPreflightUnansweredError,
  preflightInstalledCerudend
} from '../install/cerudend-remote-preflight'

type CerudendCandidatePreflightFailure = {
  // A failed preflight is remembered as host incompatibility; an unanswered one is retried next connect.
  code: 'cerudend_candidate_preflight_failed' | 'cerudend_candidate_preflight_unanswered'
  failure: string
}

/** Preflight before any stop; asked to, the candidate also names the daemon generations under the served data root. */
export async function preflightCerudendCandidate(
  options: Omit<Parameters<typeof preflightInstalledCerudend>[0], 'probeDaemonsUnder'> & {
    userDataDir: string
  },
  probeDaemons: boolean
): Promise<
  { hostDaemonProtocols: readonly number[] | undefined } | CerudendCandidatePreflightFailure
> {
  try {
    const answer = await preflightInstalledCerudend({
      ...options,
      ...(probeDaemons ? { probeDaemonsUnder: options.userDataDir } : {})
    })
    return { hostDaemonProtocols: answer.liveDaemonProtocols ?? undefined }
  } catch (error) {
    options.signal?.throwIfAborted()
    return {
      code:
        error instanceof CerudendPreflightUnansweredError
          ? 'cerudend_candidate_preflight_unanswered'
          : 'cerudend_candidate_preflight_failed',
      failure: `Candidate profile preflight failed; the incumbent was not stopped: ${errorMessage(error)}`
    }
  }
}
