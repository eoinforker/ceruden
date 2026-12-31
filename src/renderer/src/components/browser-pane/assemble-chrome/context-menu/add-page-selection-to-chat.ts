import { openAddToChatMenuAt } from '@/components/native-chat/selection-quotes/add-to-chat-point-menu'

/** Page text under its address, quoted so the agent can tell it from what the user types. */
export function quotePageSelection(selectionText: string, pageUrl: string): string {
  const quoted = selectionText
    .trim()
    .split(/\r?\n/)
    .map((line) => `> ${line}`.trimEnd())
    .join('\n')
  return `${pageUrl}\n${quoted}`
}

export function addPageSelectionToChat(
  worktreeId: string,
  at: { x: number; y: number }
): (selectionText: string, pageUrl: string) => void {
  return (selectionText, pageUrl) =>
    openAddToChatMenuAt({
      worktreeId,
      quote: quotePageSelection(selectionText, pageUrl),
      launchSource: 'native_chat',
      x: at.x,
      y: at.y
    })
}
