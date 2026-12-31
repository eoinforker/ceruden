import { openAppHttpLink } from '@/lib/browser/navigation/app-http-link-open'

export const GITHUB_ISSUES_URL = 'https://github.com/eoinforker/ceruden/issues'
// GitHub refuses longer links.
const MAX_ISSUE_URL_LENGTH = 7500
const TITLE_MAX_LENGTH = 80

function issueUrl(title: string, body: string): string {
  return `${GITHUB_ISSUES_URL}/new?${new URLSearchParams({ title, body }).toString()}`
}

function issueTitle(text: string): string {
  const line = text.trim().split('\n', 1)[0] ?? ''
  return line.length > TITLE_MAX_LENGTH ? `${line.slice(0, TITLE_MAX_LENGTH - 1)}…` : line
}

/** Opens a prefilled issue in the system browser, where the user is signed in. Resolves to
 *  'copied' when the text was too long for a link and went to the clipboard instead. */
export async function openGitHubIssue(text: string): Promise<'filled' | 'copied'> {
  const title = issueTitle(text)
  const url = issueUrl(title, text)
  if (url.length <= MAX_ISSUE_URL_LENGTH) {
    openAppHttpLink(url, { destination: 'system' })
    return 'filled'
  }
  await window.api.ui.writeClipboardText(text)
  openAppHttpLink(issueUrl(title, ''), { destination: 'system' })
  return 'copied'
}
