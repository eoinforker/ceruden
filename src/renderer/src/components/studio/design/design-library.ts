import type { DesignRecipe } from '../../../../../shared/studio/design/design-recipe'

export type SavedDesign = { id: string; recipe: DesignRecipe; savedAt: number }

const STORE = 'designs'
/** The board as it was left, kept beside the designs saved by hand. */
export const OPEN_DESIGN_ID = 'open'

function openLibrary(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('ceruden-design-board', 1)
    request.addEventListener('upgradeneeded', () => {
      request.result.createObjectStore(STORE, { keyPath: 'id' })
    })
    request.addEventListener('success', () => resolve(request.result))
    request.addEventListener('error', () => reject(request.error))
  })
}

async function run<T>(
  mode: IDBTransactionMode,
  work: (store: IDBObjectStore) => IDBRequest<T>
): Promise<T> {
  const db = await openLibrary()
  return new Promise((resolve, reject) => {
    let settled = false
    const finish = (fn: () => void): void => {
      if (settled) {
        return
      }
      settled = true
      db.close()
      fn()
    }
    try {
      const transaction = db.transaction(STORE, mode)
      const request = work(transaction.objectStore(STORE))
      transaction.addEventListener('complete', () => finish(() => resolve(request.result)))
      transaction.addEventListener('abort', () =>
        finish(() => reject(transaction.error ?? new Error('Design storage transaction aborted')))
      )
      transaction.addEventListener('error', () =>
        finish(() => reject(transaction.error ?? new Error('Design storage transaction failed')))
      )
    } catch (error) {
      finish(() => reject(error instanceof Error ? error : new Error(String(error))))
    }
  })
}

export const listDesigns = (): Promise<SavedDesign[]> =>
  run<SavedDesign[]>('readonly', (store) => store.getAll())

export const saveDesign = (design: SavedDesign): Promise<unknown> =>
  run('readwrite', (store) => store.put(design))

export const deleteDesign = (id: string): Promise<unknown> =>
  run('readwrite', (store) => store.delete(id))
