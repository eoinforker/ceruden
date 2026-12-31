import { describe, expect, it } from 'vitest'
import {
  createPromptStashStore,
  PROMPT_STASH_STORAGE_KEY,
  shouldOfferPromptStash,
  type PromptStashStorageLike
} from './prompt-stash'

function createMemoryStorage(): PromptStashStorageLike & { data: Map<string, string> } {
  const data = new Map<string, string>()
  return {
    data,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => {
      data.set(key, value)
    },
    removeItem: (key) => {
      data.delete(key)
    }
  }
}

describe('prompt-stash', () => {
  it('offers stashing only for multiline or long drafts', () => {
    expect(shouldOfferPromptStash('')).toBe(false)
    expect(shouldOfferPromptStash('   ')).toBe(false)
    expect(shouldOfferPromptStash('short prompt')).toBe(false)
    expect(shouldOfferPromptStash('line one\nline two')).toBe(true)
    expect(shouldOfferPromptStash('a'.repeat(40))).toBe(true)
  })

  it('stashes and pops drafts per worktree and cleans up storage when empty', () => {
    const storage = createMemoryStorage()
    let now = 1_000
    const store = createPromptStashStore({ storage, now: () => now })

    expect(store.stash('wt-1', '   ')).toBe(false)
    expect(storage.data.has(PROMPT_STASH_STORAGE_KEY)).toBe(false)

    expect(store.stash('wt-1', 'First long prompt for worktree one')).toBe(true)
    now += 100
    expect(store.stash('wt-1', 'Second long prompt for worktree one')).toBe(true)
    expect(store.stash('wt-2', 'Prompt for worktree two')).toBe(true)

    expect(store.peek('wt-1')?.text).toBe('Second long prompt for worktree one')
    expect(store.peek('wt-2')?.text).toBe('Prompt for worktree two')

    const reloaded = createPromptStashStore({ storage, now: () => now })
    expect(reloaded.pop('wt-1')?.text).toBe('Second long prompt for worktree one')
    expect(reloaded.pop('wt-1')?.text).toBe('First long prompt for worktree one')
    expect(reloaded.pop('wt-1')).toBeNull()
    expect(reloaded.pop('wt-2')?.text).toBe('Prompt for worktree two')
    expect(storage.data.has(PROMPT_STASH_STORAGE_KEY)).toBe(false)
  })

  it('recovers cleanly from corrupt storage and falls back to memory when storage throws', () => {
    const corrupt = createMemoryStorage()
    corrupt.data.set(PROMPT_STASH_STORAGE_KEY, '{not-valid-json')
    const recovered = createPromptStashStore({ storage: corrupt })
    expect(recovered.peek('wt-1')).toBeNull()

    const throwingStorage: PromptStashStorageLike = {
      getItem: () => {
        throw new Error('denied')
      },
      setItem: () => {
        throw new Error('quota')
      },
      removeItem: () => {
        throw new Error('denied')
      }
    }
    const fallback = createPromptStashStore({ storage: throwingStorage })
    expect(fallback.stash('wt-1', 'Draft parked in memory')).toBe(true)
    expect(fallback.pop('wt-1')?.text).toBe('Draft parked in memory')
    expect(fallback.peek('wt-1')).toBeNull()
  })
})
