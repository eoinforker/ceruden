import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import type { SshTarget } from '../../../../shared/remote-runtime/ssh/ssh-types'
import { visibleSessionHostIds } from './cerudend-retained-source-session'

const tempDirs: string[] = []

afterEach(() => {
  while (tempDirs.length > 0) {
    rmSync(tempDirs.pop()!, { recursive: true, force: true })
  }
})

function sshTarget(id: string, extra: Partial<SshTarget> = {}): SshTarget {
  return {
    id,
    label: id,
    host: `${id}.example.invalid`,
    port: 22,
    username: 'user',
    ...extra
  }
}

describe('visibleSessionHostIds (#42761)', () => {
  it('hides frozen journal-less fenced ssh partitions while preserving unfenced, rolled-back, and provisioning targets', () => {
    const userData = mkdtempSync(join(tmpdir(), 'ceruden-retained-session-'))
    tempDirs.push(userData)
    const store = {
      getSshTargets: () => [
        sshTarget('manual'),
        sshTarget('legacy-fenced', { cerudendFence: { environmentId: 'env-1' } }),
        sshTarget('rolled-back', {
          cerudendFence: { environmentId: 'env-2', sourceChangedAt: '2026-12-01T00:00:00.000Z' }
        }),
        sshTarget('provisioning', {
          cerudendFence: { environmentId: 'env-3' },
          cerudendProvisioning: { requestId: 'env-3', name: 'prov' }
        })
      ]
    }

    expect(
      visibleSessionHostIds(
        store,
        ['ssh:manual', 'ssh:legacy-fenced', 'ssh:rolled-back', 'ssh:provisioning', 'runtime:env-1'],
        () => userData
      )
    ).toEqual(['ssh:manual', 'ssh:rolled-back', 'ssh:provisioning', 'runtime:env-1'])
  })
})
