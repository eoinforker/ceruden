import { LoadingSpinner } from '@/components/ui/LoadingSpinner'
import { useTranslate } from '@/i18n/use-translate'
import type { LivePageSend } from './use-live-page-send'

export type ShowAndTellLive = Pick<LivePageSend, 'state' | 'sentIds' | 'unconfirmed'> & {
  /** Who is being shown; null while nothing goes out live. */
  agent: string | null
  onStop: () => void
  menu: React.ReactNode
}

/** Where the words and clicks are going, in the card's footer. */
export function LiveSendStatus({
  live,
  recording,
  allSent
}: {
  live: ShowAndTellLive
  recording: boolean
  allSent: boolean
}): React.JSX.Element | null {
  const t = useTranslate()
  const { agent, state, unconfirmed } = live
  if (!agent) {
    return state === 'lost' ? (
      <>{t('browser.showAndTell.live.lost', "That agent is gone. What's left wasn't sent.")}</>
    ) : recording ? (
      <>{t('browser.showAndTell.nothingSent', "You'll read it back before anything is sent.")}</>
    ) : null
  }
  if (state === 'needs-answer') {
    return (
      <>
        {t('browser.showAndTell.live.needsAnswer', 'Answer {{agent}} first. The rest goes after.', {
          agent
        })}
      </>
    )
  }
  if (state === 'waiting') {
    return (
      <>
        {t('browser.showAndTell.live.waiting', "{{agent}} can't take messages yet. Holding on.", {
          agent
        })}
      </>
    )
  }
  if (unconfirmed) {
    return (
      <>
        {t('browser.showAndTell.live.unconfirmed', 'Check that {{agent}} got the last message.', {
          agent
        })}
      </>
    )
  }
  if (recording) {
    return (
      <>{t('browser.showAndTell.live.on', 'Going to {{agent}} each time you pause.', { agent })}</>
    )
  }
  return allSent ? (
    <>{t('browser.showAndTell.live.done', '{{agent}} has all of it.', { agent })}</>
  ) : (
    <span className="flex items-center gap-1.5">
      <LoadingSpinner className="size-3.5" />
      {t('browser.showAndTell.live.finishing', 'Sending the rest to {{agent}}', { agent })}
    </span>
  )
}
