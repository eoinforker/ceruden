import { cerudenSessionAddressSql } from '../ceruden-session-address-sql'
import type { CerudenSessionId } from '../../../../../shared/agent-session/identity/ceruden-session-address'
import type { RunRow } from '../orchestration-records'

type RunCoordinatorCerudenSessionFields = Pick<
  RunRow,
  | 'coordinator_ceruden_session_id'
  | 'coordinator_ceruden_session_id_generation'
  | 'consumer_generation'
>

/** Count a coordinator session id only at its stamped consumer generation; older writers bump generation without clearing it. */
export function currentRunCoordinatorCerudenSessionId(
  run: RunCoordinatorCerudenSessionFields
): CerudenSessionId | null {
  return run.coordinator_ceruden_session_id_generation === run.consumer_generation
    ? run.coordinator_ceruden_session_id
    : null
}

/** The same rule in SQL, for a `runs` row named `row` (a table name, alias, or `NEW`). */
export function currentRunCoordinatorCerudenSessionIdSql(row: string): string {
  return `(CASE WHEN ${row}.coordinator_ceruden_session_id_generation = ${row}.consumer_generation
    THEN ${row}.coordinator_ceruden_session_id END)`
}

/** The coordinator's `ceruden_session_id:<id>` address in SQL; NULL when it has no current Ceruden session id. */
export function currentRunCoordinatorSessionAddressSql(row: string): string {
  return cerudenSessionAddressSql(currentRunCoordinatorCerudenSessionIdSql(row))
}
