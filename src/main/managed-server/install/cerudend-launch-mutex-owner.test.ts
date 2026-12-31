// Run the guard's launch-mutex owner judgment in /bin/sh with its inputs stubbed.
import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { posixSlotLaunchGuardCommands } from './cerudend-remote-pid-marker'
import { getRemoteHostPlatform } from '../../ssh/remote-host/ssh-remote-platform'

const describeOnPosix = process.platform === 'win32' ? describe.skip : describe
const root = mkdtempSync(join(tmpdir(), 'cerudend-mutex-owner-'))
const ownerFile = join(root, 'owner.tag.4242')
writeFileSync(ownerFile, '')
afterAll(() => rmSync(root, { recursive: true, force: true }))

const OURS = 'linux:boot-a:900/[222]'
/** Our boot and namespace id under another PID 1 start: an ended instance whose id was reused. */
const REUSED_NS = 'linux:boot-a:40/[222]'

type Owner = {
  boot: string
  /** cerudend_pid_state: 0 alive, 1 gone, 2 can't signal (EPERM). */
  pidState: 0 | 1 | 2
  start?: string
  nowStart?: string
  flock?: boolean
  /** Whether this guard holds the flock itself; default true. */
  ourFlock?: boolean
  nsEnded?: boolean
  machine?: string
}

function definitions(os: 'linux-x64' | 'darwin-arm64'): string {
  const commands = posixSlotLaunchGuardCommands({
    host: getRemoteHostPlatform(os),
    lockPath: '/x/launch.lock',
    pidFile: '/x/pid',
    readinessFile: '/x/ready',
    slotBootTag: 'tag',
    crossNsProbe: 'echo UNKNOWN',
    launcher: '',
    server: '',
    standalone: ''
  }).join(' ')
  expect(commands).toContain('cerudend_reclaim=0; cerudend_owner_gone && cerudend_reclaim=1;')
  const gone = /cerudend_owner_gone\(\) \{.*?return 1; \};/u.exec(commands)?.[0]
  const here = /cerudend_owner_here\(\) \{.*?; \}; \}; \};/u.exec(commands)?.[0]
  expect(gone && here).toBeTruthy()
  return `${here} ${gone}`
}

/** 0 when the guard would remove this owner file. */
function ownerGone(owner: Owner, os: 'linux-x64' | 'darwin-arm64' = 'linux-x64'): number {
  const stubs =
    `cerudend_pid_state() { return ${owner.pidState}; }; cerudend_pstart() { printf "%s" '${owner.nowStart ?? ''}'; }; ` +
    `cerudend_path_is_local() { return 0; }; cerudend_owner_ns_ended() { return ${owner.nsEnded ? 0 : 1}; }; `
  const vars =
    `cerudend_lboot='${OURS}'; cerudend_pns='[222]'; cerudend_lid=machine-a; cerudend_lmid=machine-a; cerudend_bt=; ` +
    `cerudend_flk=${owner.ourFlock === false ? "''" : 'flock'}; cerudend_of=${JSON.stringify(ownerFile)}; cerudend_lp=4242; cerudend_oh='${owner.boot}'; ` +
    `cerudend_os='${owner.start ?? ''}'; cerudend_omid='${owner.machine ?? 'machine-a'}'; cerudend_oflk='${owner.flock ? 'flock' : ''}'; `
  const run = spawnSync(
    '/bin/sh',
    ['-c', `${vars}${stubs}${definitions(os)} cerudend_owner_gone`],
    {
      encoding: 'utf8'
    }
  )
  expect(run.stderr).toBe('')
  return run.status ?? -1
}

describeOnPosix('launch-mutex owner judgment', () => {
  it('judges an owner of this instance by its PID and start time alone', () => {
    expect(ownerGone({ boot: OURS, pidState: 1 })).toBe(0)
    expect(ownerGone({ boot: OURS, pidState: 0, start: '77', nowStart: '78' })).toBe(0)
    expect(ownerGone({ boot: OURS, pidState: 0, start: '77', nowStart: '77', flock: true })).toBe(1)
    expect(ownerGone({ boot: OURS, pidState: 2, flock: true, nsEnded: true })).toBe(1)
  })

  it('reclaims an owner whose namespace id was reused once its PID is gone or reused', () => {
    expect(ownerGone({ boot: REUSED_NS, pidState: 1 })).toBe(0)
    expect(ownerGone({ boot: REUSED_NS, pidState: 0, start: '77', nowStart: '78' })).toBe(0)
  })

  it.each<[string, Owner]>([
    ['its PID now names a process we cannot signal', { boot: REUSED_NS, pidState: 2, flock: true }],
    ['its start line is empty', { boot: REUSED_NS, pidState: 0, flock: true }],
    ['its PID start time is unreadable', { boot: REUSED_NS, pidState: 0, start: '77', flock: true }]
  ])('still applies the flock rule to such an owner when %s', (_why, owner) => {
    expect(ownerGone(owner)).toBe(0)
    expect(ownerGone({ ...owner, flock: false })).toBe(1)
  })

  it.each<[string, Owner]>([
    ['a PID we cannot signal', { boot: REUSED_NS, pidState: 2, flock: true }],
    [
      'a live PID with its recorded start',
      { boot: REUSED_NS, pidState: 0, start: '77', nowStart: '77', flock: true }
    ]
  ])('reclaims a flock owner with %s only while this guard holds the flock too', (_why, owner) => {
    // Without our own flock nothing proves the owner's flock was released: it may be live here.
    expect(ownerGone({ ...owner, ourFlock: false })).toBe(1)
    expect(ownerGone({ ...owner, ourFlock: true })).toBe(0)
  })

  it('applies only the cross-instance rules to an owner from another namespace', () => {
    const other = 'linux:boot-a:40/[111]'
    expect(ownerGone({ boot: other, pidState: 1 })).toBe(1)
    expect(ownerGone({ boot: other, pidState: 1, flock: true })).toBe(0)
    expect(ownerGone({ boot: other, pidState: 1, nsEnded: true })).toBe(0)
    expect(ownerGone({ boot: other, pidState: 1, nsEnded: true }, 'darwin-arm64')).toBe(1)
  })

  it('never judges by PID an owner from another machine', () => {
    expect(ownerGone({ boot: OURS, pidState: 1, machine: 'machine-b' })).toBe(1)
  })
})
