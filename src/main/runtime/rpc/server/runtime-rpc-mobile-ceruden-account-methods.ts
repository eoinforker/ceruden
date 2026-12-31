/** The host's own Ceruden account sign-in, which a phone runs on the host it names; spread into the
 *  execution-host routes. Signing in/out needs the same power as running commands on the host. */
export const MOBILE_CERUDEN_ACCOUNT_RPC_METHODS = [
  'cerudenAccount.selectOrg',
  'cerudenAccount.signIn.cancel',
  'cerudenAccount.signIn.complete',
  'cerudenAccount.signIn.start',
  'cerudenAccount.signIn.wait',
  'cerudenAccount.signOut',
  'cerudenAccount.status',
  'cerudenAccount.subscribe',
  'cerudenAccount.unsubscribe'
] as const
