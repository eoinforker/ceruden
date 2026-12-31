import type { useTranslate } from '@/i18n/use-translate'
import type { UnfinishedReason } from '../../../../../../shared/unfinished-work/unfinished-work'

export function unfinishedReasonLabel(
  reason: UnfinishedReason,
  t: ReturnType<typeof useTranslate>
): string {
  switch (reason.code) {
    case 'cut-off':
      return t('unfinishedWork.cutOff', 'Stopped partway')
    case 'failed':
      return t('unfinishedWork.failed', 'The last reply failed')
    case 'usage-limit':
      return t('unfinishedWork.usageLimit', 'Stopped at a usage limit')
    case 'question':
      return t('unfinishedWork.question', 'Waiting for your answer')
    case 'uncommitted':
      if (reason.count === null) {
        return t('unfinishedWork.manyFiles', 'Many files not committed')
      }
      return reason.count === 1
        ? t('unfinishedWork.oneFile', '1 file not committed')
        : t('unfinishedWork.files', '{{count}} files not committed', { count: reason.count })
    case 'unpushed':
      return reason.count === 1
        ? t('unfinishedWork.oneUnpushed', '1 commit not pushed')
        : t('unfinishedWork.unpushed', '{{count}} commits not pushed', { count: reason.count ?? 0 })
    case 'unmerged':
      return reason.count === 1
        ? t('unfinishedWork.oneUnmerged', '1 commit not pushed or merged')
        : t('unfinishedWork.unmerged', '{{count}} commits not pushed or merged', {
            count: reason.count ?? 0
          })
  }
}
