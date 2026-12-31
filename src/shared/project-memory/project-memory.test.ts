import { describe, expect, it } from 'vitest'
import { findMemory, memoryPath, mergeMemory, type ProjectMemoryRecord } from './project-memory'

const record = (id: string, over: Partial<ProjectMemoryRecord> = {}): ProjectMemoryRecord => ({
  id,
  kind: 'decision',
  topic: 'storage',
  text: id,
  files: [],
  by: { kind: 'agent', name: 'a' },
  at: 1,
  ...over
})

describe('project memory', () => {
  it('keeps paths inside the project', () => {
    expect(memoryPath('src\\a\\..\\b.ts')).toBe('src/b.ts')
    for (const path of ['../x', 'a/../../x', '/etc/passwd', 'C:\\x', '\\\\host\\x', '.', 'a\nb']) {
      expect(memoryPath(path)).toBeNull()
    }
  })

  it('reaches the same records whichever way two computers swap', () => {
    const left = [record('a'), record('b', { at: 2 }), record('c', { kind: 'claim', endsAt: 50 })]
    const right = [
      record('b', { at: 2, text: '', removedAt: 9 }),
      record('c', { kind: 'claim', endsAt: 90, endedAt: 40 })
    ]
    const key = (r: ProjectMemoryRecord) => [r.id, r.removedAt, r.endsAt, r.endedAt, r.text]
    const sorted = (rs: ProjectMemoryRecord[]) => rs.map(key).sort()
    const one = mergeMemory(left, right, 10)
    expect(sorted(one)).toEqual(sorted(mergeMemory(right, left, 10)))
    expect(sorted(mergeMemory(one, right, 10))).toEqual(sorted(one))
    // Removing the newest decision does not bring the older one back.
    expect(findMemory(one, {}, 10)).toEqual([])
    expect(findMemory(one, { history: true }, 10).map((r) => r.id)).toEqual(['c', 'a'])
  })
})
