import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { assertSafeCerudendBunOutDir } from './cerudend-bun-out-dir-guard.mjs'

const dirs = []

afterEach(() => {
  for (const dir of dirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true })
  }
})

describe('assertSafeCerudendBunOutDir', () => {
  it('allows subdirectories under repo out/, tmpdir, and RUNNER_TEMP', () => {
    const sandbox = mkdtempSync(join(tmpdir(), 'cerudend-out-guard-'))
    dirs.push(sandbox)
    const root = join(sandbox, 'repo')
    const tmp = join(sandbox, 'tmp')
    const runnerTemp = join(sandbox, 'runner-temp')
    mkdirSync(join(root, 'out'), { recursive: true })
    mkdirSync(tmp, { recursive: true })
    mkdirSync(runnerTemp, { recursive: true })

    expect(() =>
      assertSafeCerudendBunOutDir(join(root, 'out', 'cerudend-bun'), {
        root,
        tmpDir: tmp,
        homeDir: sandbox
      })
    ).not.toThrow()
    expect(() =>
      assertSafeCerudendBunOutDir(join(tmp, 'cerudend-bun-smoke'), {
        root,
        tmpDir: tmp,
        homeDir: sandbox
      })
    ).not.toThrow()
    expect(() =>
      assertSafeCerudendBunOutDir(join(runnerTemp, 'bun-cerudend'), {
        root,
        tmpDir: tmp,
        homeDir: sandbox,
        runnerTemp
      })
    ).not.toThrow()
  })

  it('refuses filesystem root, repo root, home dir, base out/ dir, and arbitrary paths', () => {
    const sandbox = mkdtempSync(join(tmpdir(), 'cerudend-out-guard-'))
    dirs.push(sandbox)
    const root = join(sandbox, 'repo')
    const tmp = join(sandbox, 'tmp')
    const home = join(sandbox, 'home')
    const unrelated = join(sandbox, 'unrelated')
    mkdirSync(join(root, 'out'), { recursive: true })
    mkdirSync(tmp, { recursive: true })
    mkdirSync(home, { recursive: true })
    mkdirSync(unrelated, { recursive: true })

    const opts = { root, tmpDir: tmp, homeDir: home }
    expect(() => assertSafeCerudendBunOutDir('/', opts)).toThrow(/filesystem root/i)
    expect(() => assertSafeCerudendBunOutDir(root, opts)).toThrow(/repository root/i)
    expect(() => assertSafeCerudendBunOutDir(home, opts)).toThrow(/home directory/i)
    expect(() => assertSafeCerudendBunOutDir(join(root, 'out'), opts)).toThrow(/base directory/i)
    expect(() => assertSafeCerudendBunOutDir(tmp, opts)).toThrow(/base directory/i)
    expect(() => assertSafeCerudendBunOutDir(unrelated, opts)).toThrow(
      /Refusing to recursively delete/i
    )
    expect(() => assertSafeCerudendBunOutDir(join(root, 'out', '..', 'unrelated'), opts)).toThrow(
      /Refusing to recursively delete/i
    )
  })

  it('refuses an ancestor of the repo or home even inside an allowed root or with opt-in', () => {
    const sandbox = mkdtempSync(join(tmpdir(), 'cerudend-out-guard-'))
    dirs.push(sandbox)
    const work = join(sandbox, 'work')
    const root = join(work, 'repo')
    const home = join(work, 'home')
    mkdirSync(join(root, 'out'), { recursive: true })
    mkdirSync(home, { recursive: true })
    writeFileSync(join(work, '.build-hash'), 'abc123\n')

    // tmpDir is the sandbox, so `work` would otherwise pass as a tmp subdirectory.
    const opts = { root, tmpDir: sandbox, homeDir: home, allowUnsafe: true }
    expect(() => assertSafeCerudendBunOutDir(work, opts)).toThrow(/contains/i)
    expect(() => assertSafeCerudendBunOutDir(join(root, 'out', 'cerudend-bun'), opts)).not.toThrow()
  })

  it('allows an existing directory outside out/ only with a build marker or explicit opt-in', () => {
    const sandbox = mkdtempSync(join(tmpdir(), 'cerudend-out-guard-'))
    dirs.push(sandbox)
    const root = join(sandbox, 'repo')
    const tmp = join(sandbox, 'tmp')
    const custom = join(sandbox, 'custom-dir')
    mkdirSync(join(root, 'out'), { recursive: true })
    mkdirSync(tmp, { recursive: true })
    mkdirSync(custom, { recursive: true })

    const opts = { root, tmpDir: tmp, homeDir: join(sandbox, 'home') }
    expect(() => assertSafeCerudendBunOutDir(custom, opts)).toThrow(
      /Refusing to recursively delete/i
    )
    expect(() => assertSafeCerudendBunOutDir(custom, { ...opts, allowUnsafe: true })).not.toThrow()

    writeFileSync(join(custom, '.build-hash'), 'abc123\n')
    expect(() => assertSafeCerudendBunOutDir(custom, opts)).not.toThrow()
  })

  it('canonicalizes multi-level nonexistent --out-dir paths under symlinked roots', () => {
    const sandbox = mkdtempSync(join(tmpdir(), 'cerudend-out-guard-symlink-'))
    dirs.push(sandbox)
    const realTmp = join(sandbox, 'real-tmp')
    const linkTmp = join(sandbox, 'link-tmp')
    const realRoot = join(sandbox, 'real-repo')
    const linkRoot = join(sandbox, 'link-repo')
    mkdirSync(realTmp, { recursive: true })
    mkdirSync(realRoot, { recursive: true })
    symlinkSync(realTmp, linkTmp)
    symlinkSync(realRoot, linkRoot)

    // Neither `stage/` nor `stage/cerudend-bun` exists yet under the symlinked tmp root.
    expect(() =>
      assertSafeCerudendBunOutDir(join(linkTmp, 'stage', 'nested', 'cerudend-bun'), {
        root: realRoot,
        tmpDir: realTmp,
        homeDir: join(sandbox, 'home')
      })
    ).not.toThrow()

    // `out/` does not exist yet in a fresh checkout under a symlinked repo path.
    expect(() =>
      assertSafeCerudendBunOutDir(join(linkRoot, 'out', 'cerudend-bun'), {
        root: realRoot,
        tmpDir: realTmp,
        homeDir: join(sandbox, 'home')
      })
    ).not.toThrow()
  })
})
