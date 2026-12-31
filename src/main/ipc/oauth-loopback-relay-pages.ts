import type { OauthLoopbackOutcome } from '../../shared/oauth-loopback-ipc'
import { translateMain } from '../i18n/main-i18n'
import { cerudenCallbackOutcome } from '../ceruden-profiles/cloud-auth/profile-cloud-callback-page'

export const oauthLoopbackOutcomeHtml = ({ ok, heading, line }: OauthLoopbackOutcome): string =>
  cerudenCallbackOutcome({
    ok,
    heading:
      heading ??
      (ok
        ? translateMain('bots.toolApp.signedIn', 'Signed in')
        : translateMain('auth.callback.couldNotSignIn', 'Couldn’t sign in')),
    line:
      line ??
      (ok
        ? translateMain(
            'auth.callback.closeTabReturnCeruden',
            'You can close this tab and return to Ceruden.'
          )
        : translateMain('auth.callback.returnAndTryAgain', 'Return to Ceruden and try again.'))
  })

export const oauthLoopbackHoldPendingHtml = (): string =>
  cerudenCallbackOutcome({
    ok: null,
    heading: translateMain('auth.callback.finishingInCeruden', 'Finishing in Ceruden'),
    line: translateMain(
      'auth.callback.checkInCeruden',
      'Return to Ceruden to check whether sign-in completed.'
    )
  })

export const oauthLoopbackStrayMessage = (): string =>
  translateMain('auth.callback.nothingToFinish', 'Nothing to finish here. Return to Ceruden.')
