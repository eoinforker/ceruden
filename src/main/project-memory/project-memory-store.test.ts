import { mkdtemp, readdir, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { beforeEach, describe, expect, it } from 'vitest'
import { ProjectMemoryStore, type ProjectMemoryDraft } from './project-memory-store'

const agent = (chat: string) => ({ kind: 'agent' as const, name: chat, chat, workspace: 'w' })
const decide = (chat: string, text: string, replaces?: string): ProjectMemoryDraft => ({
  kind: 'decision',
  topic: 'API errors',
  text,
  by: agent(chat),
  ...(replaces ? { replaces } : {})
})
const idOf = (added: Awaited<ReturnType<ProjectMemoryStore['add']>>): string => {
  if (!('added' in added)) {
    throw new Error(added.refused)
  }
  return added.added.id
}

let dir: string
let now: number
let store: ProjectMemoryStore
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'project-memory-'))
  now = 1_000_000
  store = new ProjectMemoryStore(
    () => dir,
    () => now
  )
})

describe('ProjectMemoryStore', () => {
  it('lets only one of two agents replace the decision both read', async () => {
    const first = idOf(await store.add('p', decide('one', 'Return a code')))
    const [a, b] = await Promise.all([
      store.add('p', decide('one', 'Return a body', first)),
      store.add('p', decide('two', 'Throw', first))
    ])
    expect('added' in a).toBe(true)
    expect(b).toMatchObject({ refused: 'decided', standing: { text: 'Return a body' } })
  })

  it('holds files for one agent until it is done or its time is up', async () => {
    const claim = (chat: string, file: string): ProjectMemoryDraft => ({
      kind: 'claim',
      text: '',
      files: [file],
      by: agent(chat)
    })
    await store.add('p', claim('one', 'src/api'))
    expect(await store.add('p', claim('two', 'src/api/errors.ts'))).toMatchObject({
      refused: 'claimed',
      standing: { by: { chat: 'one' } }
    })
    expect('added' in (await store.add('p', claim('one', 'src/api/errors.ts')))).toBe(true)
    expect(await store.end('p', { by: agent('two') })).toBe(0)
    expect(await store.end('p', { by: agent('one') })).toBe(1)
    expect('added' in (await store.add('p', claim('two', 'src/api')))).toBe(true)
    now += 61 * 60_000
    expect('added' in (await store.add('p', claim('one', 'src/api')))).toBe(true)
  })

  it("keeps the person's words from agents, and a damaged file from being overwritten", async () => {
    const mine = idOf(
      await store.add('p', { kind: 'note', text: 'Ask first', by: { kind: 'person', name: '' } })
    )
    expect(await store.remove('p', mine, 'agent')).toBe('theirs')
    const [file] = await readdir(dir)
    await writeFile(join(dir, file!), '{"records": [')
    await store.add('p', decide('one', 'New'))
    expect((await readdir(dir)).some((name) => name.includes('.damaged-'))).toBe(true)
    expect((await store.read('p')).map((r) => r.text)).toEqual(['New'])
  })
})
