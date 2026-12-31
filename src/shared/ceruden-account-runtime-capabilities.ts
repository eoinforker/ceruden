// Host-advertised: cerudenAccount.* lets a client sign this host's Ceruden account in and out.
export const CERUDEN_ACCOUNT_SERVER_SIGN_IN_RUNTIME_CAPABILITY =
  'ceruden-account.server-sign-in.v1' as const

// Host-advertised: `cerudenAccount.signIn.start` takes `approveInBrowser`, so nothing is pasted back.
export const CERUDEN_ACCOUNT_APPROVE_IN_BROWSER_RUNTIME_CAPABILITY =
  'ceruden-account.server-sign-in.approve-in-browser.v1' as const
