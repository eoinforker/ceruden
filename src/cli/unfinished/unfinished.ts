// `ceru unfinished`: work chats left behind.
import type { UnfinishedItem } from '../../shared/unfinished-work/unfinished-work'
import { unfinishedReasonText } from '../../shared/unfinished-work/unfinished-work-reason-text'
import type { UnfinishedWorkFound } from '../../shared/unfinished-work/unfinished-work-results'
import type { CommandHandler } from '../dispatch/dispatch'
import { printResult } from '../output/command-result-output'

function age(at: number): string {
  const minutes = Math.max(1, Math.round((Date.now() - at) / 60_000))
  if (minutes < 90) {
    return `${minutes} min ago`
  }
  const hours = Math.round(minutes / 60)
  return hours < 48 ? `${hours} h ago` : `${Math.round(hours / 24)} days ago`
}

function formatItem(item: UnfinishedItem): string {
  const title = item.chat ? item.chat.name || 'Untitled chat' : item.workspaceName
  const where = item.chat ? `  chat in ${item.workspaceName}` : '  workspace'
  const why = item.reasons.map(unfinishedReasonText).join(', ')
  return `${title}\n${where}, ${age(item.at)}: ${why}`
}

export const UNFINISHED_HANDLERS: Record<string, CommandHandler> = {
  unfinished: async ({ client, json }) => {
    const response = await client.call<UnfinishedWorkFound>('unfinished.list')
    printResult(response, json, ({ items, moreWorkspaces }) =>
      [
        items.length > 0 ? items.map(formatItem).join('\n\n') : 'Nothing is unfinished.',
        ...(moreWorkspaces ? ['Older workspaces were not checked.'] : [])
      ].join('\n\n')
    )
  }
}
