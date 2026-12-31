import { type BotConnector, botsLinkSummary } from '@/components/bots/bot-connectors'
import { slackWorkspaces } from '@/components/bots/slack/SlackWorkspacesSettings'
import { translate } from '@/i18n/i18n'
import type { Bot } from '../../../../../shared/bot-types'

export function connectorSummary(
  id: BotConnector['id'],
  bots: readonly Bot[],
  googleConnected: boolean,
  cloudOffered: boolean
): string {
  if (id === 'discord' || id === 'telegram' || id === 'lark') {
    return botsLinkSummary(bots, id)
  }
  const connected =
    id === 'linear'
      ? bots.some((bot) => bot.linear)
      : id === 'github'
        ? bots.some((bot) => bot.github)
        : id === 'google'
          ? googleConnected
          : slackWorkspaces(bots).length > 0
  if (connected) {
    return translate('settings.bots.slackConnected', 'Connected')
  }
  if (!cloudOffered && id !== 'google') {
    return translate('bots.cloudSignIn.notAvailable', 'Not available yet')
  }
  const empty: Partial<Record<BotConnector['id'], string>> = {
    linear: translate('settings.bots.noLinearBots', 'No bots on Linear yet'),
    github: translate('settings.bots.noGitHubBots', 'No bots on GitHub yet'),
    google: translate('settings.bots.googleNotConnected', 'Not connected yet')
  }
  return empty[id] ?? translate('settings.bots.noSlackWorkspaces', 'No Slack workspaces yet')
}
