// English wording for the CLI; the app translates its own.
import type { UnfinishedReason } from './unfinished-work'

const counted = (count: number, one: string, many: string): string =>
  `${count} ${count === 1 ? one : many}`

export function unfinishedReasonText(reason: UnfinishedReason): string {
  switch (reason.code) {
    case 'cut-off':
      return 'Stopped partway'
    case 'failed':
      return 'The last reply failed'
    case 'usage-limit':
      return 'Stopped at a usage limit'
    case 'question':
      return 'Waiting for your answer'
    case 'uncommitted':
      return reason.count === null
        ? 'Many files not committed'
        : `${counted(reason.count, 'file', 'files')} not committed`
    case 'unpushed':
      return `${counted(reason.count ?? 0, 'commit', 'commits')} not pushed`
    case 'unmerged':
      return `${counted(reason.count ?? 0, 'commit', 'commits')} not pushed or merged`
  }
}
