import { getAppEnvironment } from '../../shared/app-lifecycle/app-environment'
import { botAccountSwitchBlocker } from '../bots/bot-account-switch-blocker'
import { CerudenAccountService } from '../ceruden-profiles/ceruden-account-service'
import { flushUnsavedCloudSessions } from '../ceruden-profiles/cloud-session/profile-cloud-session-owner'
import {
  installCerudenServerSignIn,
  CerudenServerSignIn
} from '../ceruden-profiles/ceruden-server-sign-in'
import { GoogleConnect, installGoogleConnect } from '../google/google-connect'
import type { BotController } from '../bots/bot-controller'
import type { ConnectorCloud } from '../connector-cloud/connector-cloud'
import type { CerudendRelay } from './cerudend-relay'
import type { BackendServiceCleanup } from '../backend/service-composition'
import { cerudendServedProfileId } from './cerudend-served-profile'
import type * as CerudendConnector from './cerudend-connector'
import { scheduleTeamPolicyRefresh } from '../ceruden-profiles/cloud-auth/team-policy-refresh'

/** The daemon's relay host and its Ceruden account, which signs the relay in and out. */
export async function installCerudendRelayAndAccount(
  runtime: Parameters<typeof installCerudendCerudenAccount>[0],
  registerCleanup: (cleanup: BackendServiceCleanup) => void
): Promise<CerudendRelay> {
  const { createCerudendRelay } = await import('./cerudend-relay')
  const relay = createCerudendRelay(registerCleanup)
  installCerudendCerudenAccount(runtime, relay, registerCleanup)
  return relay
}

/** The daemon's connector host, loaded on first use like its relay. */
export async function installCerudendConnectorHost(
  ...args: Parameters<typeof CerudendConnector.installCerudendConnector>
): Promise<ReturnType<typeof CerudendConnector.installCerudendConnector>> {
  const { installCerudendConnector } = await import('./cerudend-connector')
  return installCerudendConnector(...args)
}

/** cerudend's Ceruden account: signed in only through a client that relays the code, never a browser here. */
export function installCerudendCerudenAccount(
  runtime: {
    bots: Pick<BotController, 'list'>
    serveCerudenProfile: (profileId: string) => void
    getConnectorCloud: () => Pick<
      ConnectorCloud,
      'accountChanged' | 'signOutStarted' | 'signOutFinished' | 'signedIn'
    > | null
  },
  relay: Pick<CerudendRelay, 'accountChanged' | 'signOutStarted'>,
  registerCleanup: (cleanup: BackendServiceCleanup) => void,
  /** The profile cerudend serves, chosen at startup. */
  profileId = cerudendServedProfileId()
): void {
  if (profileId) {
    runtime.serveCerudenProfile(profileId)
  }
  const account = new CerudenAccountService({
    openBrowser: async () => {
      throw new Error(
        'This server has no browser. Sign it in from a paired client or `ceru auth login`.'
      )
    },
    accountBoundLinks: botAccountSwitchBlocker({
      bots: () => runtime.bots,
      profileId: () => profileId
    }),
    // A sign-out or switch on this server stops its relay and connector at once, as on the desktop.
    hooks: {
      onAuthMutation: () => {
        relay.accountChanged()
        runtime.getConnectorCloud()?.accountChanged()
      },
      onSignedIn: () => runtime.getConnectorCloud()?.signedIn(),
      onBeforeSignOut: () => {
        relay.signOutStarted()
        runtime.getConnectorCloud()?.signOutStarted()
      },
      onAfterSignOut: () => runtime.getConnectorCloud()?.signOutFinished()
    }
  })
  const server = new CerudenServerSignIn({ account })
  installCerudenServerSignIn(server)
  server.startDailyRefresh()
  registerCleanup(scheduleTeamPolicyRefresh(account))
  // A rotation saved only in memory would be replayed after restart and end the session family.
  getAppEnvironment().onWillQuit(flushUnsavedCloudSessions)
  registerCleanup(() => installCerudenServerSignIn(null))
  // No browser here: Google sign-in prints its link and takes the pasted address, or a paired desktop's.
  installGoogleConnect(new GoogleConnect())
  registerCleanup(() => installGoogleConnect(null))
}
