import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { ProjectMemoryExchange as ProjectMemoryExchangeParams } from '../../shared/rpc-contract/project-memory/project-memory-params'
import { projectMemoryInstructions } from './project-memory-instructions'
import { ProjectMemoryExchange, type ProjectMemoryServers } from './project-memory-exchange'
import { ProjectMemoryStore } from './project-memory-store'

const PROJECT = 'github:acme/storefront'
const person = { kind: 'person' as const, name: '' }

async function computer(): Promise<ProjectMemoryStore> {
  const dir = await mkdtemp(join(tmpdir(), 'project-memory-'))
  return new ProjectMemoryStore(() => dir)
}

function paired(other: ProjectMemoryStore, known: boolean, sent: unknown[]): ProjectMemoryServers {
  return {
    listOrchestrationWorkerServers: async () => [{ environmentId: 'other', name: 'Other' }],
    callOrchestrationWorkerServer: async (_id, _method, params) => {
      const { records } = ProjectMemoryExchangeParams.parse(params)
      sent.push(...records)
      if (!known) {
        return { known, records: [] }
      }
      await other.merge(PROJECT, records)
      return { known, records: await other.read(PROJECT) }
    }
  }
}

describe('ProjectMemoryExchange', () => {
  it('leaves both computers with the same memory', async () => {
    const [here, there] = [await computer(), await computer()]
    await here.add(PROJECT, { kind: 'note', text: 'from here', by: person })
    await there.add(PROJECT, { kind: 'note', text: 'from there', by: person })
    const exchange = new ProjectMemoryExchange(here)
    await exchange.refresh(paired(there, true, []), PROJECT)
    for (const store of [here, there]) {
      expect((await store.read(PROJECT)).map((r) => r.text).sort()).toEqual([
        'from here',
        'from there'
      ])
    }
    expect(exchange.isShared(PROJECT)).toBe(true)
    // Words from another computer never become a standing instruction here.
    const told = projectMemoryInstructions(await here.read(PROJECT), 0)
    expect(told).toContain('from here')
    expect(told).not.toContain('from there')
  })

  it('sends nothing to a computer without the project', async () => {
    const here = await computer()
    await here.add(PROJECT, { kind: 'note', text: 'private', by: person })
    const sent: unknown[] = []
    const exchange = new ProjectMemoryExchange(here)
    await exchange.refresh(paired(await computer(), false, sent), PROJECT)
    expect(sent).toEqual([])
    expect(exchange.isShared(PROJECT)).toBe(false)
  })
})
