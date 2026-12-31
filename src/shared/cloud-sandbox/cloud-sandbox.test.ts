import { describe, expect, it } from 'vitest'
import {
  CERUDEN_CLOUD_PROVIDERS,
  createCerudenCloudSandboxManager,
  decodeCerudenPairingUri,
  encodeCerudenPairingUri,
  validateCloudRepoUrl
} from './index'

describe('Ceruden Cloud Sandbox contract and pairing URI', () => {
  it('encodes and decodes ceruden://pair E2EE descriptors and rejects spoofed authorities', () => {
    const uri = encodeCerudenPairingUri({
      v: 1,
      kind: 'ceruden-cloud-sandbox',
      sandboxId: 'csb_abc123',
      provider: 'cloudflare',
      region: 'wnam',
      e2eePubKey: 'ceruden_pk_demo',
      relayUrl: 'wss://relay.ceruden.local/e2ee/cloudflare/csb_abc123',
      wakeTokenId: 'cwt_1234',
      expiresAt: 1_900_000_000_000
    })
    expect(uri.startsWith('ceruden://pair?code=')).toBe(true)

    const decoded = decodeCerudenPairingUri(uri)
    expect(decoded.sandboxId).toBe('csb_abc123')
    expect(decoded.provider).toBe('cloudflare')
    expect(decoded.region).toBe('wnam')

    const spoofed = uri.replace('ceruden://pair', 'ceruden://pairing')
    expect(() => decodeCerudenPairingUri(spoofed)).toThrow(/exact ceruden:\/\/pair/i)
    expect(() => decodeCerudenPairingUri('https://pair?code=abc')).toThrow(
      /exact ceruden:\/\/pair/i
    )
  })

  it('validates git repository URLs and rejects embedded credentials or unsafe schemes', () => {
    expect(validateCloudRepoUrl('https://github.com/eoinforker/ceruden.git')).toBe(
      'https://github.com/eoinforker/ceruden.git'
    )
    expect(validateCloudRepoUrl('git@github.com:eoinforker/ceruden.git')).toBe(
      'git@github.com:eoinforker/ceruden.git'
    )
    expect(validateCloudRepoUrl('ssh://git@example.com/team/repo.git')).toBe(
      'ssh://git@example.com/team/repo.git'
    )
    expect(validateCloudRepoUrl(undefined)).toBeNull()

    const credentialedUrl = [
      'https://',
      'user',
      ':',
      'token',
      '@example.invalid/org/repo.git'
    ].join('')
    expect(() => validateCloudRepoUrl(credentialedUrl)).toThrow(/credentials/i)
    expect(() => validateCloudRepoUrl('file:///etc/passwd')).toThrow(/https:\/\/ or ssh:\/\//i)
    expect(() => validateCloudRepoUrl('https://github.com/org/repo with spaces')).toThrow(
      /whitespace/i
    )
  })
})

describe('CerudenCloudSandboxManager lifecycle', () => {
  it('provisions all four provider profiles with ceruden://pair URIs and idle sleep policies', async () => {
    let nowMs = 1_760_000_000_000
    const manager = createCerudenCloudSandboxManager({ now: () => nowMs })

    expect(CERUDEN_CLOUD_PROVIDERS.map((p) => p.provider)).toEqual([
      'cloudflare',
      'fly',
      'byo-ssh',
      'tailscale'
    ])

    const cf = await manager.createSandbox({
      name: 'Edge Design Worker',
      provider: 'cloudflare',
      repoUrl: 'https://github.com/eoinforker/ceruden',
      idleMinutes: 10
    })
    const fly = await manager.createSandbox({
      name: 'Fly Build Box',
      provider: 'fly',
      region: 'iad',
      idleMinutes: 20
    })
    const ssh = await manager.createSandbox({
      name: 'Studio Linux Box',
      provider: 'byo-ssh'
    })
    const ts = await manager.createSandbox({
      name: 'Home Tailnet Mac',
      provider: 'tailscale'
    })

    expect(cf.pairingUri.startsWith('ceruden://pair?code=')).toBe(true)
    expect(decodeCerudenPairingUri(cf.pairingUri).sandboxId).toBe(cf.id)
    expect(cf.region).toBe('wnam')
    expect(fly.region).toBe('iad')
    expect(ssh.region).toBe('self-hosted')
    expect(ts.region).toBe('tailnet')

    // Advance 12 minutes: cloudflare (10m idle) sleeps; fly (20m), ssh, tailscale stay running.
    nowMs += 12 * 60_000
    const status = manager.getStatus()
    expect(status.activeCount).toBe(3)
    expect(status.sleepingCount).toBe(1)
    expect(manager.getSandbox(cf.id)?.state).toBe('sleeping')
    expect(manager.getSandbox(fly.id)?.state).toBe('running')
    expect(manager.getSandbox(ssh.id)?.state).toBe('running')
    expect(manager.getSandbox(ts.id)?.state).toBe('running')
  })

  it('wakes sleeping sandboxes with valid mobile wake tokens and revokes tokens on stop', async () => {
    let nowMs = 1_760_000_000_000
    const manager = createCerudenCloudSandboxManager({ now: () => nowMs })
    const sandbox = await manager.createSandbox({
      name: 'Overnight Runner',
      provider: 'fly',
      idleMinutes: 5,
      wakeOnMobile: true
    })

    const issued = await manager.issueMobileWakeToken(sandbox.id, 60)
    expect(issued.wakeToken.startsWith('ceruden_wake_')).toBe(true)

    // Sleep after 6 minutes of inactivity.
    nowMs += 6 * 60_000
    expect(manager.getSandbox(sandbox.id)?.state).toBe('sleeping')

    // Wrong token must fail.
    const badWake = await manager.wakeWithMobileToken(sandbox.id, 'ceruden_wake_wrong')
    expect(badWake.woke).toBe(false)
    expect(manager.getSandbox(sandbox.id)?.state).toBe('sleeping')

    // Valid token wakes sandbox back to running.
    const goodWake = await manager.wakeWithMobileToken(sandbox.id, issued.wakeToken)
    expect(goodWake).toEqual({ woke: true, state: 'running' })
    expect(manager.getSandbox(sandbox.id)?.state).toBe('running')

    // Stop revokes wake tokens and makes repeated stop idempotent.
    expect(manager.stopSandbox(sandbox.id)).toEqual({ stopped: true })
    expect(manager.stopSandbox(sandbox.id)).toEqual({ stopped: false })
    const afterStop = await manager.wakeWithMobileToken(sandbox.id, issued.wakeToken)
    expect(afterStop.woke).toBe(false)
    expect(afterStop.state).toBe('stopped')
  })

  it('rejects expired mobile wake tokens and enforces sandbox capacity', async () => {
    let nowMs = 1_760_000_000_000
    const manager = createCerudenCloudSandboxManager({ maxSandboxes: 1, now: () => nowMs })
    const sandbox = await manager.createSandbox({
      name: 'Single Slot Box',
      provider: 'cloudflare',
      idleMinutes: 5
    })
    const shortToken = await manager.issueMobileWakeToken(sandbox.id, 2)

    await expect(manager.createSandbox({ name: 'Second Box' })).rejects.toThrow(/limit reached/i)

    nowMs += 6 * 60_000
    const expired = await manager.wakeWithMobileToken(sandbox.id, shortToken.wakeToken)
    expect(expired.woke).toBe(false)

    manager.dispose()
    expect(manager.getStatus().activeCount).toBe(0)
    expect(manager.getStatus().sleepingCount).toBe(0)
  })
})
