import type { NativeChatCerudenStopSay } from '../../../../../../src/shared/native-chat/transcript/continuation/native-chat-ceruden-stop-words'
import type { Translate } from '../../../../i18n/mobile-i18n'

export function nativeChatCerudenStopSay(t: Translate): NativeChatCerudenStopSay {
  return (id, machine) => {
    const copy = {
      update: () =>
        t(
          'chat.cerudenStop.update',
          'Ceruden on {{machine}} restarted for an update while this response was in progress.',
          { machine }
        ),
      quit: () =>
        t(
          'chat.cerudenStop.quit',
          'Ceruden on {{machine}} was closed while this response was in progress.',
          { machine }
        ),
      crash: () =>
        t(
          'chat.cerudenStop.crash',
          'Ceruden on {{machine}} stopped unexpectedly while this response was in progress.',
          { machine }
        ),
      reboot: () =>
        t('chat.cerudenStop.reboot', '{{machine}} restarted while this response was in progress.', {
          machine
        }),
      rebootUnnamed: () =>
        t(
          'chat.cerudenStop.rebootUnnamed',
          'The remote server restarted while this response was in progress.'
        ),
      remote: () =>
        t(
          'chat.cerudenStop.remote',
          'Ceruden on {{machine}} stopped while this response was in progress.',
          { machine }
        ),
      canContinue: () =>
        t('chat.cerudenStop.canContinue', 'You can continue in this conversation.'),
      unnamedServer: () => t('chat.cerudenStop.unnamedServer', 'the remote server')
    }
    return copy[id]()
  }
}
