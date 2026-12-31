import { describe, expect, it } from 'vitest'
import { CLOUD_COMPUTER_RECIPE_ID } from '../../shared/cloud-computer/cloud-computer'
import type { EphemeralVmRuntimeRecord } from '../../shared/remote-runtime/ephemeral-vm-store/ephemeral-vm-runtimes'
import type { ProviderComputer } from './cloud-computer-account'
import { joinCloudComputers } from './cloud-computer-inventory'
import { sleptSince } from './slept-cloud-computers'
import { isUnfinishedCloudComputer } from './unfinished-cloud-computers'

function record(over: Partial<EphemeralVmRuntimeRecord>): EphemeralVmRuntimeRecord {
  return {
    id: 'r1',
    recipeId: CLOUD_COMPUTER_RECIPE_ID,
    status: 'running',
    cleanupStatus: 'not_started',
    createdAt: 1,
    updatedAt: 1,
    ...over
  }
}

function computer(over: Partial<ProviderComputer>): ProviderComputer {
  return {
    id: 'box1',
    name: 'one',
    instanceId: 'r1',
    installId: 'here',
    state: 'on',
    size: 'default',
    awakeSince: null,
    sleepsAt: null,
    filesKeptUntil: null,
    monthDollars: null,
    ...over
  }
}

describe('cloud computer records', () => {
  it('lists a computer no record covers first, and never drops one the provider can’t confirm', () => {
    const found = [computer({}), computer({ id: 'box2', instanceId: 'lost', installId: 'other' })]
    const both = joinCloudComputers(found, [record({}), record({ id: 'r2' })], 'here')
    expect(both.map(({ machineId, runtimeId, state }) => [machineId, runtimeId, state])).toEqual([
      ['box2', null, 'on'],
      ['box1', 'r1', 'on'],
      [null, 'r2', 'gone']
    ])
    expect(both[0]?.fromElsewhere).toBe(true)
    expect(joinCloudComputers(null, [record({})], null).map(({ state }) => state)).toEqual([
      'unknown'
    ])
  })

  it('never marks a computer asleep on an answer older than its last wake', () => {
    const asleep = [computer({ state: 'asleep' })]
    expect(sleptSince([record({})], [record({})], asleep)).toHaveLength(1)
    expect(sleptSince([record({})], [record({ updatedAt: 2 })], asleep)).toEqual([])
    expect(sleptSince([record({})], [record({})], [computer({})])).toEqual([])
  })

  it('only deletes computers that hold no finished work or were already asked to go', () => {
    const result: EphemeralVmRuntimeRecord['recipeResult'] = {
      schemaVersion: 1,
      connection: {
        type: 'ssh',
        projectRoot: '/workspace',
        target: { label: 'Test', host: 'vm.example.invalid', port: 22, username: 'dev' }
      }
    }
    expect(isUnfinishedCloudComputer(record({ status: 'failed' }))).toBe(true)
    expect(
      isUnfinishedCloudComputer(record({ status: 'cleanup_failed', recipeResult: result }))
    ).toBe(true)
    for (const status of ['running', 'suspended', 'resume_failed', 'suspend_failed'] as const) {
      expect(isUnfinishedCloudComputer(record({ status, recipeResult: result }))).toBe(false)
    }
    expect(isUnfinishedCloudComputer(record({ status: 'failed', recipeResult: result }))).toBe(
      false
    )
    expect(isUnfinishedCloudComputer(record({ status: 'failed', recipeId: 'my-vm' }))).toBe(false)
  })
})
