import { readFile, rm, stat, symlink, utimes, writeFile } from 'node:fs/promises'
import { basename, join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { CERUDEND_MANAGED_ACTIVATION_ROOT_ENV } from '../../../shared/remote-runtime/serve-supervisor/cerudend-managed-launch-env'
import {
  consumeCerudendStartupQualification,
  isQualifiableCerudendSlot,
  cerudendStartupQualificationKey,
  cerudendStartupQualificationUnchangedBy,
  recordCerudendStartupQualification
} from './cerudend-startup-qualification'
import { createQualifiableCerudendSlot } from './testing/qualifiable-cerudend-slot-fixture'

const cleanups: (() => Promise<void>)[] = []
afterEach(async () => {
  await Promise.all(cleanups.splice(0).map((cleanup) => cleanup()))
})

/** Same length and same mtime: only the inode change time tells the files apart. */
async function rewriteInPlace(path: string): Promise<void> {
  const before = await stat(path)
  const text = await readFile(path, 'utf8')
  await writeFile(path, text.replace(/^\/\//, '/*').replace(/\n$/, '*'))
  await utimes(path, before.atime, before.mtime)
}

describe('startup qualification of a standalone slot', () => {
  it('admits only a slot directly under the serving profile, or a managed one', async () => {
    const { userDataPath, slotDir } = await createQualifiableCerudendSlot()
    const profile = { CERUDEN_USER_DATA: userDataPath }

    expect(await isQualifiableCerudendSlot(slotDir, profile, undefined)).toBe(true)
    expect(
      await isQualifiableCerudendSlot(
        slotDir,
        { CERUDEN_USER_DATA: join(userDataPath, 'other') },
        undefined
      )
    ).toBe(false)
    expect(
      await isQualifiableCerudendSlot(
        join(userDataPath, '.ceruden-remote', 'runtimes'),
        profile,
        undefined
      )
    ).toBe(false)
    expect(
      await isQualifiableCerudendSlot('/opt/ceruden-server/cerudend', profile, undefined)
    ).toBe(false)

    // A data root configured through a link owns the same slots, whichever spelling the slot has.
    const alias = `${userDataPath}-alias`
    await symlink(userDataPath, alias)
    cleanups.push(() => rm(alias, { force: true }))
    const aliased = { CERUDEN_USER_DATA: alias }
    expect(await isQualifiableCerudendSlot(slotDir, aliased, undefined)).toBe(true)
    expect(
      await isQualifiableCerudendSlot(
        join(alias, '.ceruden-remote', basename(slotDir)),
        profile,
        undefined
      )
    ).toBe(true)
    expect(
      await isQualifiableCerudendSlot('/opt/ceruden-server/cerudend', aliased, undefined)
    ).toBe(false)
    expect(
      await isQualifiableCerudendSlot(
        '/opt/ceruden-server/cerudend',
        { [CERUDEND_MANAGED_ACTIVATION_ROOT_ENV]: '/x' },
        undefined
      )
    ).toBe(true)
  })

  it('vouches once for a slot the full check left untouched', async () => {
    const { slotDir, version } = await createQualifiableCerudendSlot()

    const { key } = await cerudendStartupQualificationUnchangedBy(
      slotDir,
      version,
      async () => 'checked'
    )
    expect(key).not.toBeNull()
    await recordCerudendStartupQualification(slotDir, key!)

    const atLaunch = await cerudendStartupQualificationKey(slotDir, version)
    expect(await consumeCerudendStartupQualification(slotDir, atLaunch)).toBe(true)
    expect(await consumeCerudendStartupQualification(slotDir, atLaunch)).toBe(false)
  })

  it('does not vouch when a file changed while the full check ran', async () => {
    const { slotDir, version, artifacts } = await createQualifiableCerudendSlot()

    const { key } = await cerudendStartupQualificationUnchangedBy(slotDir, version, () =>
      rewriteInPlace(join(slotDir, artifacts[0]))
    )

    expect(key).toBeNull()
  })

  it.each(['artifact', 'runtime', 'environment'] as const)(
    'requires the full check again after the %s changes',
    async (changed) => {
      const { slotDir, version, artifacts, userDataPath } = await createQualifiableCerudendSlot()
      const runtime = join(userDataPath, 'node')
      await writeFile(runtime, '// runtime 1\n')
      const env = { TMPDIR: '/tmp/one' }
      await recordCerudendStartupQualification(
        slotDir,
        await cerudendStartupQualificationKey(slotDir, version, env, runtime)
      )

      if (changed === 'artifact') {
        await rewriteInPlace(join(slotDir, artifacts.at(-1)!))
      } else if (changed === 'runtime') {
        await rewriteInPlace(runtime)
      }
      const atLaunch = await cerudendStartupQualificationKey(
        slotDir,
        version,
        changed === 'environment' ? { TMPDIR: '/tmp/two' } : env,
        runtime
      )

      expect(await consumeCerudendStartupQualification(slotDir, atLaunch)).toBe(false)
    }
  )

  it.each([
    [
      'CERUDEN_USE_RUST_PTY_HOST',
      { CERUDEN_USE_RUST_PTY_HOST: '1' },
      { CERUDEN_USE_RUST_PTY_HOST: '0' }
    ],
    [
      'CERUDEN_TERMINAL_HOST_BIN',
      { CERUDEN_TERMINAL_HOST_BIN: '/a/ceruden-terminal-host' },
      { CERUDEN_TERMINAL_HOST_BIN: '/b/ceruden-terminal-host' }
    ]
  ] as const)(
    'invalidates qualification when %s changes',
    async (_name, initialEnv, changedEnv) => {
      const { slotDir, version, userDataPath } = await createQualifiableCerudendSlot()
      const runtime = join(userDataPath, 'node')
      await writeFile(runtime, '// runtime 1\n')
      await recordCerudendStartupQualification(
        slotDir,
        await cerudendStartupQualificationKey(slotDir, version, initialEnv, runtime)
      )

      const atLaunch = await cerudendStartupQualificationKey(slotDir, version, changedEnv, runtime)
      expect(await consumeCerudendStartupQualification(slotDir, atLaunch)).toBe(false)
    }
  )
})
