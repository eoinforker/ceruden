import type { Store } from '../../loading-store/store'
import {
  listCerudendMigrationSourceCutovers,
  setCerudendMigrationJournalChangeListener
} from '../cutover-journals/cerudend-migration-cutover-journal'

export function installCerudendMigrationScrollbackRetention(
  userDataPath: string,
  store: Pick<Store, 'syncCerudendMigrationScrollbackRetention'>
): void {
  const sync = (path: string): void => {
    try {
      // Retain bytes until durable commit/abort; closed tabs must still upload on retry.
      const pending = listCerudendMigrationSourceCutovers(path).filter(
        (cutover) => cutover.phase === 'source-fenced' || cutover.phase === 'destination-staged'
      )
      store.syncCerudendMigrationScrollbackRetention(pending.map((cutover) => cutover.manifest))
    } catch (error) {
      // An unreadable journal keeps whatever is held; releasing on a guess could lose bytes.
      console.warn('[cerudend-migration] Could not sync scrollback retention:', error)
    }
  }
  setCerudendMigrationJournalChangeListener(sync)
  sync(userDataPath)
}
