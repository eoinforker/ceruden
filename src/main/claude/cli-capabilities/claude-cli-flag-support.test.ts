import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, it, vi } from 'vitest'
import {
  CLAUDE_MCP_SERVERS_INITIALIZE_DELIVERY,
  CLAUDE_PLUGIN_DIR_FLAG,
  CLAUDE_THINKING_DISPLAY_FLAG,
  claudeBinaryKey,
  createClaudeCliFlagSupport
} from './claude-cli-flag-support'

const tempDirs: string[] = []

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true })
  }
})

it('expires managed-settings flag refusals after the TTL while keeping unknown-option refusals', async () => {
  let now = 1_000
  const support = createClaudeCliFlagSupport({
    probe: async () => '2.1.94',
    keyOf: async () => '/usr/bin/claude\n1\n/repo',
    budgetMs: 500,
    now: () => now,
    managedRefusalTtlMs: 60_000
  })
  const launch = { command: 'claude', cwd: '/repo', env: { CLAUDE_CONFIG_DIR: '/acct-a' } }

  expect(await support.check(CLAUDE_PLUGIN_DIR_FLAG, launch)).toBe('supported')

  support.observeExit(
    launch,
    new Error(
      "--plugin-dir is disabled by your organization's managed settings (disableSideloadFlags)"
    )
  )
  await Promise.resolve()

  expect(await support.check(CLAUDE_PLUGIN_DIR_FLAG, launch)).toBe('unsupported')

  now += 60_000
  expect(await support.check(CLAUDE_PLUGIN_DIR_FLAG, launch)).toBe('supported')

  support.observeExit(launch, new Error("unknown option '--plugin-dir'"))
  await Promise.resolve()

  now += 600_000
  expect(await support.check(CLAUDE_PLUGIN_DIR_FLAG, launch)).toBe('unsupported')
})

it('proves stdin MCP server delivery from 2.1.326 and remembers a CLI that refused it', async () => {
  const supportAt = (version: string) =>
    createClaudeCliFlagSupport({
      probe: async () => version,
      keyOf: async () => `/usr/bin/claude\n${version}\n/repo`,
      budgetMs: 500,
      now: () => 0
    })
  const launch = { command: 'claude', cwd: '/repo', env: {} }
  // 2.1.261 through 2.1.325 take the flag but start without the servers.
  expect(await supportAt('2.1.325').check(CLAUDE_MCP_SERVERS_INITIALIZE_DELIVERY, launch)).toBe(
    'unsupported'
  )

  for (const refusal of [
    // The SDK's words when it ends the session, as Ceruden's control request rethrows them.
    'This Claude Code (version 2.1.300) is too old to read MCP servers from the initialize request, so it started without them.',
    "claude stream-json exited (code 1): error: unknown option '--await-initialize'"
  ]) {
    const support = supportAt('2.1.326')
    expect(await support.check(CLAUDE_MCP_SERVERS_INITIALIZE_DELIVERY, launch)).toBe('supported')
    support.observeExit(launch, new Error(refusal))
    await Promise.resolve()
    expect(await support.check(CLAUDE_MCP_SERVERS_INITIALIZE_DELIVERY, launch)).toBe('unsupported')
  }
})

it('shares cache keys across cwds for direct binaries while isolating shims and small wrappers', async () => {
  const root = mkdtempSync(join(tmpdir(), 'claude-flag-key-'))
  tempDirs.push(root)
  const directBin = join(root, 'claude-native')
  writeFileSync(directBin, Buffer.alloc(1_050_000, 1))
  const wrapper = join(root, 'claude-wrapper')
  writeFileSync(wrapper, '#!/bin/sh\nexec claude "$@"\n')
  const shimDir = join(root, 'shims')
  mkdirSync(shimDir, { recursive: true })
  const shimBin = join(shimDir, 'claude')
  writeFileSync(shimBin, Buffer.alloc(1_050_000, 2))

  expect(await claudeBinaryKey(directBin, '/repo-a')).toBe(
    await claudeBinaryKey(directBin, '/repo-b')
  )
  expect(await claudeBinaryKey(wrapper, '/repo-a')).not.toBe(
    await claudeBinaryKey(wrapper, '/repo-b')
  )
  expect(await claudeBinaryKey(shimBin, '/repo-a')).not.toBe(
    await claudeBinaryKey(shimBin, '/repo-b')
  )

  const beforeSizeChange = await claudeBinaryKey(directBin, '/repo-a')
  writeFileSync(directBin, Buffer.alloc(1_050_016, 1))
  expect(await claudeBinaryKey(directBin, '/repo-a')).not.toBe(beforeSizeChange)
})

it('persists discovered CLI versions to disk so cold restarts skip spawning a version probe', async () => {
  const root = mkdtempSync(join(tmpdir(), 'claude-flag-cache-'))
  tempDirs.push(root)
  const binary = join(root, 'claude')
  writeFileSync(binary, Buffer.alloc(1_050_000, 3))
  const cacheFile = join(root, 'claude-cli-version-cache.json')

  const firstProbe = vi.fn(async () => '2.1.358')
  const first = createClaudeCliFlagSupport({
    probe: firstProbe,
    keyOf: claudeBinaryKey,
    budgetMs: 500,
    now: () => 0,
    cachePath: () => cacheFile
  })
  expect(
    await first.check(CLAUDE_THINKING_DISPLAY_FLAG, { command: binary, cwd: '/repo-a', env: {} })
  ).toBe('supported')
  expect(firstProbe).toHaveBeenCalledTimes(1)

  // Wait for the background atomic write to flush before opening a cold instance.
  await vi.waitFor(async () => {
    const secondProbe = vi.fn(async () => '2.1.358')
    const second = createClaudeCliFlagSupport({
      probe: secondProbe,
      keyOf: claudeBinaryKey,
      budgetMs: 500,
      now: () => 0,
      cachePath: () => cacheFile
    })
    expect(
      await second.check(CLAUDE_PLUGIN_DIR_FLAG, { command: binary, cwd: '/repo-b', env: {} })
    ).toBe('supported')
    expect(secondProbe).not.toHaveBeenCalled()
  })
})
