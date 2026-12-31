import { translate } from '@/i18n/i18n'

/** Git's own wording for a repository that was never connected to a host. */
export function noRemoteMessage(detail: string | null): string | null {
  return detail && /'origin' does not appear to be a git repository/i.test(detail)
    ? translate(
        'sourceControl.remoteError.noRemote',
        "This project isn't connected to a remote yet. Create an empty repository on your Git host, then run `git remote add origin <url>` in the terminal and try again."
      )
    : null
}
