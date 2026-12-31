// How a bot's host that isn't signed in to Ceruden Cloud reads, and how it signs in. A headless Ceruden server has
// no Settings of its own: it signs in with `ceru auth login` there, or from the bot's Connectors tab
// in Ceruden on the owner's computer, which runs the same sign-in on the server.

/**
 * Whether a host's link to Ceruden Cloud waits on its Ceruden sign-in: signed out, or signed in with a sign-in
 * Ceruden Cloud refuses (`needs-sign-in`). Either way nothing reaches its bots until it signs in again.
 */
export function cerudenCloudNeedsSignIn(status: string | null | undefined): boolean {
  return status === 'signed-out' || status === 'needs-sign-in'
}

/** The headless Ceruden server's hostname, as `ceru auth login` and its approval page name it; null on a
 *  computer with Ceruden's window, which signs in from its own Settings; undefined when an older host
 *  didn't say which it is. */
export type CerudenSignInServer = string | null | undefined

/** "This computer" or "This Ceruden server (box1)". */
export function thisHost(server: CerudenSignInServer): string {
  return server ? `This Ceruden server (${server})` : 'This computer'
}

/** "This computer isn't signed in to Ceruden Cloud" (signed out, or a sign-in Ceruden Cloud refuses), or
 *  "This Ceruden server (box1) isn't signed in to Ceruden Cloud". */
export function hostNotSignedIn(server: CerudenSignInServer): string {
  return `${thisHost(server)} isn't signed in to Ceruden Cloud`
}

/**
 * How a headless server signs in, for the bot to relay (`bot`) or for its owner to read (`owner`);
 * null on a computer with Ceruden's window. Only the owner signs in: whoever approves picks the account.
 */
export function serverSignInSteps(
  server: CerudenSignInServer,
  botName: string,
  reader: 'bot' | 'owner'
): string | null {
  if (!server) {
    return null
  }
  // A sign-in Ceruden Cloud refuses is still signed in on the server, where only --switch starts again.
  const command = `\`ceru auth login\` in a terminal on ${server} (\`ceru auth login --switch\` if it says the server is already signed in)`
  return reader === 'bot'
    ? `Your owner can sign it in by running ${command}, or with Sign in on ${botName}'s Connectors tab in Ceruden on their computer.`
    : `Run ${command}, or use Sign in on ${botName}'s Connectors tab in Ceruden on your computer.`
}

/** For a host that didn't say whether it has a window (an older one): how it signs in if it has none. */
export function unknownHostSignInHint(server: CerudenSignInServer): string | null {
  return server === undefined
    ? 'On a server with no Ceruden window, `ceru auth login` on it signs it in.'
    : null
}

/** `text`, then how a headless server signs in when the host is one. */
export function withServerSignInSteps(
  text: string,
  server: CerudenSignInServer,
  botName: string,
  reader: 'bot' | 'owner'
): string {
  const steps = serverSignInSteps(server, botName, reader)
  return steps ? `${text} ${steps}` : text
}
