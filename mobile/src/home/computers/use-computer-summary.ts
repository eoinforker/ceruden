import type { Translate } from '../../i18n/mobile-i18n'
import { useMobileTranslation } from '../../i18n/use-mobile-translation'
import { statusDotColor } from '../../components/feedback/StatusDot'
import type { ConnectionVerdict } from '../../transport/connection/connection-health'
import { verdictDisplayLabel } from '../../transport/connection/connection-health'
import {
  mobileConnectionPathAccessibilityLabel,
  mobileConnectionPathLabel
} from '../../transport/connection/mobile-connection-path-label'
import { usableHostRoute, useHostRoute } from '../../transport/connection/host-route'
import { useHostDisplay } from '../../host-descriptors/use-host-display'
import type { MobileConnectionPath } from '../../transport/connection/stable-logical-rpc-client'
import type { ConnectionState } from '../../transport/connection/connection-state'
import type { HostCatalogEntry, HostProfile } from '../../host-catalog/host-profile'
import { useMobileColors } from '../../theme/use-mobile-color-scheme'
import {
  homeHostWorktreeSummary,
  type HostWorktreeInfo
} from '../../worktree/catalog/home-worktree-info'

const PROBLEM_VERDICTS: ReadonlySet<ConnectionVerdict['kind']> = new Set([
  'warning',
  'unreachable',
  'auth-failed'
])

function worktreeSummaries(info: HostWorktreeInfo | undefined, t: Translate) {
  const visual = homeHostWorktreeSummary(info, t)
  const accessibility =
    info && info.activeCount > 0 && (!info.catalogUnavailable || info.staleCounts)
      ? t(
          'components.hostCard.worktreeAccessibilitySummary',
          '{{summary}}, {{activeCount}} active',
          {
            summary: homeHostWorktreeSummary({ ...info, activeCount: 0 }, t),
            activeCount: info.activeCount
          }
        )
      : visual
  return { visual, accessibility }
}

export type ComputerSummaryInput = {
  host: HostProfile | HostCatalogEntry
  credentialStatus?: HostCatalogEntry['credentialStatus']
  state: ConnectionState
  verdict: ConnectionVerdict
  path: MobileConnectionPath
  // The summary owns fresh/stale/unavailable wording so callers cannot hide retained counts again.
  worktreeInfo?: HostWorktreeInfo
  /** Agents on this computer waiting on the user. */
  needsYou: number
}

/** What a computer's tile and its sheet say about it. */
export function useComputerSummary(props: ComputerSummaryInput) {
  const colors = useMobileColors()
  const t = useMobileTranslation()
  const credentialUnavailable = props.credentialStatus === 'temporarily-unavailable'
  const credentialMissing = props.credentialStatus === 'missing'
  // No Relay is no evidence of an old desktop: current desktops make LAN-only pairings that never gain it.
  // Its why lives in the long-press sheet; the row says it in three words.
  // A Tailscale address keeps its "check Tailscale" hint: it may reach from anywhere.
  const route = usableHostRoute(props.host, useHostRoute(props.host.id))
  const sameNetworkOnly =
    route === 'automatic' &&
    props.verdict.kind === 'unreachable' &&
    !props.verdict.hint &&
    !props.host.relay &&
    !credentialMissing &&
    props.credentialStatus !== 'temporarily-unavailable'
  const connected = props.state === 'connected' && !credentialUnavailable && !credentialMissing
  const statusLabel = credentialMissing
    ? t('components.hostCard.pairingInvalid', 'Pair again')
    : credentialUnavailable
      ? t('components.hostCard.pairingTemporarilyUnavailable', 'Pairing temporarily unavailable')
      : sameNetworkOnly
        ? t('components.hostCard.offlineSameWifiOnly', 'Offline · same Wi-Fi only')
        : verdictDisplayLabel(props.verdict, t)
  const statusVerdict: ConnectionVerdict = credentialMissing
    ? { kind: 'auth-failed', label: statusLabel }
    : credentialUnavailable
      ? { kind: 'warning', label: statusLabel }
      : props.verdict
  const dotColor = statusDotColor(colors, props.state, statusVerdict)
  // The words take the dot's severity, so an amber warning never reads red.
  const statusColor = PROBLEM_VERDICTS.has(statusVerdict.kind) ? dotColor : colors.textMuted
  const worktreeSummary = worktreeSummaries(props.worktreeInfo, t)
  const display = useHostDisplay(props.host)
  const credentialHint = credentialMissing
    ? t('components.hostCard.tapToPairAgain', 'Tap to pair again')
    : credentialUnavailable
      ? t('components.hostCard.unlockHint', 'Unlock your phone, then tap to retry')
      : null
  // The verdict's own second line (what to check on the desktop); credential copy wins.
  const verdictDetail =
    credentialHint === null && 'detail' in props.verdict ? (props.verdict.detail ?? null) : null
  // A relayed server whose rows can't be sent in one reply: its agents aren't listed, so say why.
  const tooLarge = (connected ? (props.worktreeInfo?.tooLargeHosts ?? []) : []).map((server) => ({
    key: server.hostId,
    text: t('components.hostCard.serverTooLarge', '{{name}}: too many workspaces to list', {
      name: server.label
    })
  }))
  // Keyed by what each line is about, so two servers sharing a label never collide.
  // A pick that finds nothing says so, or the computer reads as simply gone.
  const pinnedHint =
    route !== 'automatic' && !connected && props.verdict.kind !== 'normal'
      ? t('home.computers.onlyTrying', 'Only trying {{route}}', {
          route: mobileConnectionPathLabel(route, t)
        })
      : null
  const details = [
    ...[credentialHint, pinnedHint, verdictDetail].flatMap((text) =>
      text ? [{ key: text, text }] : []
    ),
    ...tooLarge
  ]
  const routeLabel = connected ? mobileConnectionPathLabel(props.path, t) : null
  const statusLine = connected && worktreeSummary.visual ? worktreeSummary.visual : statusLabel
  const needsYou = connected ? props.needsYou : 0
  const needsYouLabel =
    needsYou > 0
      ? needsYou === 1
        ? t('components.hostCard.needsYou_one', '{{count}} needs you', { count: needsYou })
        : t('components.hostCard.needsYou_other', '{{count}} need you', { count: needsYou })
      : null
  const accessibilityLabel = [
    t('components.hostCard.openHost', 'Open {{title}}', { title: display.title }),
    display.machineLine ?? display.descriptorLine,
    statusLabel,
    connected ? mobileConnectionPathAccessibilityLabel(props.path, t) : null,
    connected ? worktreeSummary.accessibility : null,
    needsYouLabel,
    ...details.map((line) => line.text)
  ]
    .filter(Boolean)
    .join(', ')
  return {
    title: display.title,
    machineLine: display.machineLine,
    connected,
    dotColor,
    statusColor,
    statusLine,
    routeLabel,
    needsYou,
    details,
    accessibilityLabel
  }
}
