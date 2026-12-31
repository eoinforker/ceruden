import { atom, derived, read, set, update } from 'ceruden'

export type Item = { id: string; title: string; done: boolean }

// `workspace` keeps one note and one list per branch.
export const note = atom('note', '', { persist: 'workspace' })
export const items = atom<Item[]>('items', [], { persist: 'workspace' })
export const editing = atom(false)
export const draft = atom('')
export const doneCount = derived(() => read(items).filter((item) => item.done).length)

export function add(): void {
  const title = read(draft).trim()
  if (title) {
    update(items, (list) => [...list, { id: crypto.randomUUID(), title, done: false }])
    set(draft, '')
  }
}

export const toggle = (id: string): void =>
  update(items, (list) =>
    list.map((item) => (item.id === id ? { ...item, done: !item.done } : item))
  )

export const clearDone = (): void => update(items, (list) => list.filter((item) => !item.done))
