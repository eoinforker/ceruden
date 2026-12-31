// Any launch the slot guard refuses reads as its check, on every path, and counts toward the cap.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type * as ExecModule from '../../ssh/remote-exec/remote-exec-command'
import { getRemoteHostPlatform } from '../../ssh/remote-host/ssh-remote-platform'
import type { CerudendHostTransport } from './cerudend-host-transport'
import { launchCerudendAndAwaitReadiness } from './cerudend-remote-runtime-control'
import { cerudendLivenessProbeCommand } from './cerudend-remote-launch'
import { probeActiveCerudendReadiness } from '../activation/cerudend-active-readiness'
import { readyLine } from '../activation/cerudend-activation-host-test-harness'
import { recoverInterruptedCerudendActivation } from '../activation/cerudend-activation-recovery'
import { cerudendActivationTransactionRoot } from '../activation/cerudend-activation-transaction'
import {
  endCerudendLaunchBlockStreaksOn,
  CerudendLaunchBlockedError,
  setCerudendLaunchBlockClockForTests
} from '../activation/cerudend-launch-blocked'

const host = vi.hoisted((): { blocked: string | null; liveness: string | null } => ({
  blocked: null,
  liveness: null
}))
vi.mock('../../ssh/remote-exec/remote-exec-command', async (original) => {
  const actual = await original<typeof ExecModule>()
  return {
    ...actual,
    execCommand: async (_conn: unknown, command: string) => {
      if (host.liveness !== null && command === host.liveness) {
        return 'LIVE\n'
      }
      if (command.includes('CERUDEND_LAUNCH_SPAWNED')) {
        if (host.blocked !== null) {
          throw actual.sshCommandExitError(
            command,
            1,
            `CERUDEND_LAUNCH_BLOCKED\nCERUDEND_LAUNCH_BLOCKED_REASON=${host.blocked}\n`
          )
        }
        return 'CERUDEND_LAUNCH_SPAWNED\n1\n'
      }
      // Readiness: the spawned cerudend is ready.
      return `${readyLine('0.1.0+aa01')}\n`
    }
  }
})

const ACTIVATION_ROOT = cerudendActivationTransactionRoot(
  getRemoteHostPlatform('linux-x64'),
  '/home/u'
)
const target = {
  getTarget: () => ({ kind: 'wsl', id: 'wsl:Ubuntu', distro: 'Ubuntu', label: 'Ubuntu' })
}
// oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the mocked execCommand answers every command.
const conn = target as unknown as CerudendHostTransport

// The streak's time floor reads this clock; tests move it by hand, never by waiting.
let clockMs = 0
const SECOND = 1_000

beforeEach(() => {
  clockMs = 0
  setCerudendLaunchBlockClockForTests(() => clockMs)
})

afterEach(() => {
  setCerudendLaunchBlockClockForTests(null)
  host.blocked = null
  host.liveness = null
  // Not through endCerudendLaunchBlockStreak, so a broken reset there can't pass by a clean slate.
  endCerudendLaunchBlockStreaksOn(conn)
})

function launch(blocked: string | null): ReturnType<typeof launchCerudendAndAwaitReadiness> {
  host.blocked = blocked
  return launchCerudendAndAwaitReadiness(
    { conn, host: getRemoteHostPlatform('linux-x64'), sleep: async () => {} },
    {
      remoteInstallDir: '/home/u/.ceruden-remote/cerudend-0.1.0+aa01',
      nodePath: '/usr/bin/node',
      fullVersion: '0.1.0+aa01',
      userDataDir: '/home/u/.ceruden',
      bindHost: '127.0.0.1',
      port: 7777,
      activationRoot: ACTIVATION_ROOT
    }
  )
}

/** A refusal `afterSeconds` after the previous one. */
async function refusal(blocked: string, afterSeconds = 0): Promise<CerudendLaunchBlockedError> {
  clockMs += afterSeconds * SECOND
  const error = await launch(blocked).catch((caught: unknown) => caught)
  if (!(error instanceof CerudendLaunchBlockedError)) {
    throw new Error(`expected a launch refusal, got ${String(error)}`)
  }
  return error
}

describe('a launch the slot guard refuses, outside any activation recovery', () => {
  it('reads as the refusing check with what to do, never as the launch command', async () => {
    const error = await refusal('S2')
    expect(error.reason).toBe('S2')
    expect(error.retry).toBe(false)
    expect(error.message).toContain('runs as another user')
    expect(error.message).toContain('(launch check S2)')
    expect(error.message).toContain('wsl --shutdown')
    expect(error.message).not.toContain('interrupted activation')
    expect(error.message).not.toMatch(/cerudend_|CERUDEND_LAUNCH_BLOCKED|Command "/u)
  })

  // A reconnect ladder strikes 3 times within seconds; BAD_META only clears after 30 s.
  it('keeps retrying self-clearing checks until 35 s have passed since the first', async () => {
    expect((await refusal('M2')).retry).toBe(true)
    expect((await refusal('M1', 1)).retry).toBe(true)
    const third = await refusal('U:BAD_META:LOCK', 2)
    expect(third.retry).toBe(true)
    expect(third.message).toContain('This usually clears by itself')
    expect((await refusal('M1', 31.9)).retry).toBe(true)
    const surfaced = await refusal('S1', 0.1)
    expect(surfaced.retry).toBe(false)
    expect(surfaced.message).toContain(
      'kept refusing for over 35 seconds (3 times or more) without a successful start in between'
    )
  })

  it('needs 3 refusals even after 35 s', async () => {
    expect((await refusal('M2')).retry).toBe(true)
    expect((await refusal('M2', 35)).retry).toBe(true)
    expect((await refusal('M2', 1)).retry).toBe(false)
  })

  // After a tripped streak the user follows the advice (wsl --shutdown); the next connect's
  // parallel pane meets M1 once. A quiet gap longer than 70 s starts a new streak.
  it('starts a new streak after a quiet gap longer than 70 s', async () => {
    expect((await refusal('M1')).retry).toBe(true)
    expect((await refusal('M1', 20)).retry).toBe(true)
    expect((await refusal('M1', 20)).retry).toBe(false)
    const fresh = await refusal('M1', 70.001)
    expect(fresh.retry).toBe(true)
    expect(fresh.message).toContain('This usually clears by itself')
    expect((await refusal('M1', 70)).retry).toBe(true)
    // Within the gap the streak goes on, and the time still counts from its first strike.
    expect((await refusal('M1', 1)).retry).toBe(false)
  })

  // The ladder's longest pause is 30 s plus up to 20% jitter, then the next deploy runs before
  // its launch refuses: those refusals stay one streak, so the ladder ends on the readable text.
  it('keeps one streak across the reconnect ladder’s longest jittered pause and deploy', async () => {
    expect((await refusal('M1')).retry).toBe(true)
    expect((await refusal('M1', 36 + 4)).retry).toBe(true)
    const last = await refusal('M1', 36 + 4)
    expect(last.retry).toBe(false)
    expect(last.message).toContain('kept refusing for over 35 seconds')
  })

  // The monotonic clock can run on across a Windows sleep; a refusal after waking starts afresh.
  it('starts a new streak after the host slept for hours', async () => {
    expect((await refusal('M1')).retry).toBe(true)
    expect((await refusal('M1', 20)).retry).toBe(true)
    expect((await refusal('M1', 8 * 60 * 60)).retry).toBe(true)
    expect((await refusal('M1', 1)).retry).toBe(true)
  })

  // Every WSL and SSH connect runs recovery right before it launches; with nothing to recover
  // that must not reset the count, or a refusal that never clears would retry forever.
  it('keeps counting across recoveries that found nothing to recover', async () => {
    const nothingToRecover = async (): Promise<void> => {
      const recovery = await recoverInterruptedCerudendActivation(
        // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the idle pre-read answers before any host step.
        { conn, host: getRemoteHostPlatform('linux-x64'), remoteHome: '/home/u' } as Parameters<
          typeof recoverInterruptedCerudendActivation
        >[0],
        { transactionAbsent: true, fenceOpen: true }
      )
      expect(recovery.outcome).toBe('none')
    }
    const retries: boolean[] = []
    for (let attempt = 0; attempt < 4; attempt += 1) {
      await nothingToRecover()
      retries.push((await refusal('M1', 20)).retry)
    }
    expect(retries).toEqual([true, true, false, false])
  })

  it('starts counting again after a connect that found the active server live and ready', async () => {
    expect((await refusal('M1')).retry).toBe(true)
    expect((await refusal('M1', 30)).retry).toBe(true)
    const installDir = '/home/u/.ceruden-remote/cerudend-0.1.0+aa01'
    host.liveness = cerudendLivenessProbeCommand(getRemoteHostPlatform('linux-x64'), installDir)
    await probeActiveCerudendReadiness(
      { conn, host: getRemoteHostPlatform('linux-x64'), remoteInstallDir: installDir },
      { fullVersion: '0.1.0+aa01', buildHash: 'abc123def4567890' }
    )
    // Without the reset this third refusal, 40 s after the first, would surface.
    expect((await refusal('M1', 10)).retry).toBe(true)
  })

  it('starts counting again after a launch that became ready', async () => {
    expect((await refusal('M2')).retry).toBe(true)
    expect((await refusal('M2', 30)).retry).toBe(true)
    await expect(launch(null)).resolves.toMatchObject({ state: 'ready' })
    // Both the count and the time start again: 3 refusals within 20 s of the new first one retry.
    expect((await refusal('M2', 10)).retry).toBe(true)
    expect((await refusal('M2', 10)).retry).toBe(true)
    expect((await refusal('M2', 10)).retry).toBe(true)
    expect((await refusal('M2', 15)).retry).toBe(false)
  })
})
