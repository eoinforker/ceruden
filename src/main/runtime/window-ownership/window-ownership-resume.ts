import type { CerudenRuntimeService } from '../ceruden-runtime'

const resumes = new WeakMap<WeakKey, PromiseWithResolvers<void>>()

/** One signal per runtime and freeze, including installer staging before Electron starts quitting. */
export function pendingWindowOwnershipResume(
  runtime: CerudenRuntimeService
): Promise<void> | undefined {
  if (!runtime.windowOwnership?.isFrozenForQuit()) {
    return undefined
  }
  let resume = resumes.get(runtime)
  if (!resume) {
    resume = Promise.withResolvers<void>()
    resumes.set(runtime, resume)
  }
  return resume.promise
}

export function notifyWindowOwnershipResumed(runtime: WeakKey): void {
  resumes.get(runtime)?.resolve()
  resumes.delete(runtime)
}
