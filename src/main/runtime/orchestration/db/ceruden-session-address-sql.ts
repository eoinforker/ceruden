import { CERUDEN_SESSION_ADDRESS_PREFIX } from '../../../../shared/agent-session/identity/ceruden-session-address-prefix'

/** Format bare ids as session addresses (NULL stays NULL); never strip addresses and risk matching handles or Runs. */
export function cerudenSessionAddressSql(cerudenSessionIdSql: string): string {
  return `('${CERUDEN_SESSION_ADDRESS_PREFIX}' || ${cerudenSessionIdSql})`
}

/** The bare id a session address names, NULL for anything else; comparing ids lets the id index serve. */
export function cerudenSessionIdOfAddressSql(addressSql: string): string {
  return `(CASE WHEN substr(${addressSql}, 1, ${CERUDEN_SESSION_ADDRESS_PREFIX.length}) = '${CERUDEN_SESSION_ADDRESS_PREFIX}'
    THEN substr(${addressSql}, ${CERUDEN_SESSION_ADDRESS_PREFIX.length + 1}) END)`
}
