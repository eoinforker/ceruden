/** Startup phase timing for the real-distro lane; inert unless its launch env sets the variable. */
export const CERUDEND_STARTUP_TIMING_ENV = 'CERUDEN_E2E_CERUDEND_STARTUP_TIMING'

export const CERUDEND_STARTUP_TIMING_PREFIX = '[cerudend] startup timing '

/** Each phase's start and end, in ms since this process started. */
type CerudendStartupPhase = [name: string, startMs: number, endMs: number]

export function createCerudendStartupTiming(
  env: NodeJS.ProcessEnv = process.env,
  now: () => number = () => performance.now(),
  write: (line: string) => void = (line) => console.error(line),
  onPhaseStart?: (name: string) => void
) {
  const enabled = env[CERUDEND_STARTUP_TIMING_ENV] === '1'
  const phases: CerudendStartupPhase[] = []
  return {
    async time<T>(name: string, run: () => Promise<T>): Promise<T> {
      onPhaseStart?.(name)
      if (!enabled) {
        return run()
      }
      const startMs = now()
      try {
        return await run()
      } finally {
        phases.push([name, Math.round(startMs), Math.round(now())])
      }
    },
    /** One stderr line, so it lands in the slot log and never in the readiness stdout. */
    report(): void {
      if (enabled) {
        write(
          `${CERUDEND_STARTUP_TIMING_PREFIX}${JSON.stringify({ readyMs: Math.round(now()), phases })}`
        )
      }
    }
  }
}

export function createCerudendStartupTimingForHost(onPhaseStart?: (name: string) => void) {
  return createCerudendStartupTiming(undefined, undefined, undefined, onPhaseStart)
}
