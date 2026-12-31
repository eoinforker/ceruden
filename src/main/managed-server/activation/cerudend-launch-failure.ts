import { CerudendWindowsLaunchFailedError } from '../install/cerudend-remote-launch-windows'
import { CerudendLaunchReadinessError } from './cerudend-active-readiness'

/** A launch that ended a run: it never became ready, or the host reported it could not start. */
export function isCerudendLaunchFailure(error: unknown): error is Error {
  return (
    error instanceof CerudendLaunchReadinessError ||
    error instanceof CerudendWindowsLaunchFailedError
  )
}

/** Only a readiness failure had a running cerudend, whose death the next cerudend will report. */
export function cerudendLaunchFailureRanProcess(error: Error): boolean {
  return error instanceof CerudendLaunchReadinessError
}
