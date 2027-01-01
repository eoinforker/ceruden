import { useMemo } from 'react'
import { useLatestHandler } from '@/lib/use-latest-handler'
import { projectionBesideStreamedText } from '../../../../../../shared/agent-session/view/structured-agent-session-streamed-text-rows'
import type { NativeChatComposerNotice } from '../../composer/controls/native-chat-composer-notice'
import type { NativeChatStructuredDockFooter } from './NativeChatStructuredDockFooter'

type DockFooterProps = Parameters<typeof NativeChatStructuredDockFooter>[0]

const EMPTY_COMPOSER_NOTICES: NativeChatComposerNotice[] = []

/** Keep dock footer props referentially stable across streaming transcript text deltas. */
export function useNativeChatStructuredDockProps(args: {
  install: DockFooterProps['install']
  stopControls: DockFooterProps['composerStopControls']
  notices: NativeChatComposerNotice[]
  messages: DockFooterProps['messages']
}): Pick<DockFooterProps, 'install' | 'composerStopControls' | 'notices' | 'messages'> {
  const { install, stopControls, notices, messages } = args
  const stopComposer = useLatestHandler(() => {
    stopControls.onStop?.()
  })
  const hasComposerStop = stopControls.onStop !== undefined
  const composerStopControls = useMemo(
    () => ({
      isWorking: stopControls.isWorking,
      isStopping: stopControls.isStopping,
      onStop: hasComposerStop ? stopComposer : undefined,
      escapeStops: stopControls.escapeStops,
      steerHead: stopControls.steerHead,
      afterStop: stopControls.afterStop
    }),
    [
      hasComposerStop,
      stopComposer,
      stopControls.afterStop,
      stopControls.escapeStops,
      stopControls.isStopping,
      stopControls.isWorking,
      stopControls.steerHead
    ]
  )
  const dockInstall = useMemo(
    () => ({
      slot: install.slot,
      signIn: install.signIn,
      agentLabel: install.agentLabel,
      unavailableHint: install.unavailableHint
    }),
    [install.agentLabel, install.signIn, install.slot, install.unavailableHint]
  )
  return {
    install: dockInstall,
    composerStopControls,
    notices: notices.length === 0 ? EMPTY_COMPOSER_NOTICES : notices,
    messages: projectionBesideStreamedText(messages)
  }
}
