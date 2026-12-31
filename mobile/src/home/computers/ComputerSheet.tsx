import {
  Blocks,
  Gauge,
  Globe,
  Split,
  SquareKanban,
  Timer,
  Trash2,
  Waypoints,
  Wifi
} from 'lucide-react-native'
import { useRef, type ReactNode } from 'react'
import { Text, View } from 'react-native'
import { KeyedBottomDrawer } from '../../components/bottom-drawer/keyed-bottom-drawer'
import {
  LIST_ICON_SIZE,
  LIST_LEADING_INSET,
  ListGroup,
  ListRow,
  SectionHeader
} from '../../components/list/ListGroup'
import type { ActionSheetAction } from '../../components/sheets/ActionSheetModal'
import { useMobileTranslation } from '../../i18n/use-mobile-translation'
import type { HostProfile } from '../../host-catalog/host-profile'
import { triggerSelection } from '../../platform/haptics/haptics'
import { radii, spacing, type } from '../../theme/mobile-theme'
import { themedStyleSheet, useThemedStyles } from '../../theme/themed-styles'
import { useMobileColors } from '../../theme/use-mobile-color-scheme'
import {
  hostRouteChoices,
  setHostRoute,
  usableHostRoute,
  useHostRoute,
  type HostRoute
} from '../../transport/connection/host-route'
import { mobileConnectionPathLabel } from '../../transport/connection/mobile-connection-path-label'
import { hostEndpointLabel } from '../../transport/hosts/host-endpoint-label'
import { ComputerPicture } from './ComputerPicture'
import { useComputerShape } from './use-computer-shape'
import { useComputerSummary, type ComputerSummaryInput } from './use-computer-summary'

export type ComputerSheetSubject = Omit<ComputerSummaryInput, 'host'> & { host: HostProfile }

export type ComputerDestination = 'workspaces' | 'tasks' | 'automations' | 'usage'

type Props = {
  computer: ComputerSheetSubject | null
  onOpen: (hostId: string, destination: ComputerDestination) => void
  /** The pick is saved; the live connection still rides the old one. */
  onRouteChanged: (hostId: string) => void
  actionsFor: (host: HostProfile) => ActionSheetAction[]
  onClose: () => void
}

const sheetKey = (computer: ComputerSheetSubject) => computer.host.id

/** One computer: where to go on it, how this phone reaches it, and looking after the pairing. */
export function ComputerSheet({ computer, onClose, ...rest }: Props) {
  const afterClose = useRef<(() => void) | null>(null)
  return (
    <KeyedBottomDrawer
      sheet={computer}
      sheetKey={sheetKey}
      onClose={onClose}
      onAfterClose={() => {
        // iOS freezes when a screen or another sheet opens over one still closing.
        const next = afterClose.current
        afterClose.current = null
        next?.()
      }}
      dragContentToDismiss
    >
      {(shown) => (
        <ComputerSheetContent
          {...rest}
          computer={shown}
          closeThen={(next) => {
            afterClose.current = next
            onClose()
          }}
        />
      )}
    </KeyedBottomDrawer>
  )
}

function ComputerSheetContent({
  computer,
  onOpen,
  onRouteChanged,
  actionsFor,
  closeThen
}: Omit<Props, 'computer' | 'onClose'> & {
  computer: ComputerSheetSubject
  closeThen: (next: () => void) => void
}) {
  const styles = useThemedStyles(stylesSheet)
  const colors = useMobileColors()
  const t = useMobileTranslation()
  const { host } = computer
  const summary = useComputerSummary(computer)
  const shape = useComputerShape(host)
  const icon = (Icon: typeof Wifi, active = false) => (
    <Icon size={LIST_ICON_SIZE} color={active ? colors.accentBlue : colors.textSecondary} />
  )
  const destination = (to: ComputerDestination, title: string, leading: ReactNode) => (
    <ListRow
      key={to}
      title={title}
      leading={leading}
      navigates
      onPress={() => closeThen(() => onOpen(host.id, to))}
    />
  )
  return (
    <View style={styles.sheet}>
      <View style={styles.header}>
        <ComputerPicture shape={shape} hostId={host.id} height={112} asleep={!summary.connected} />
        <Text style={styles.title} numberOfLines={2} accessibilityRole="header">
          {summary.title}
        </Text>
        {summary.machineLine ? <Text style={styles.line}>{summary.machineLine}</Text> : null}
        <View style={styles.status}>
          <View style={[styles.dot, { backgroundColor: summary.dotColor }]} />
          <Text style={[styles.line, { color: summary.statusColor }]}>
            {[summary.statusLine, summary.routeLabel].filter(Boolean).join(' · ')}
          </Text>
        </View>
        {summary.details.map((detail) => (
          <Text key={detail.key} style={styles.line}>
            {detail.text}
          </Text>
        ))}
      </View>
      <ListGroup separatorInset={LIST_LEADING_INSET}>
        {destination('workspaces', t('home.computers.workspaces', 'Workspaces'), icon(Blocks))}
        {summary.connected
          ? [
              destination('tasks', t('home.computers.tasks', 'Tasks'), icon(SquareKanban)),
              destination(
                'automations',
                t('home.computers.automations', 'Automations'),
                icon(Timer)
              ),
              destination('usage', t('home.computers.accounts', 'Accounts and usage'), icon(Gauge))
            ]
          : null}
      </ListGroup>
      <ComputerRoutes host={host} onRouteChanged={onRouteChanged} icon={icon} />
      <ListGroup separatorInset={LIST_LEADING_INSET}>
        {actionsFor(host).map((action) => (
          <ListRow
            key={action.id}
            title={action.label}
            destructive={action.destructive}
            leading={
              action.destructive ? (
                <Trash2 size={LIST_ICON_SIZE} color={colors.statusRed} />
              ) : action.icon ? (
                icon(action.icon)
              ) : undefined
            }
            onPress={() => closeThen(action.onPress)}
          />
        ))}
      </ListGroup>
    </View>
  )
}

const ROUTE_ICONS = { lan: Wifi, tailscale: Waypoints, relay: Globe } as const

function ComputerRoutes({
  host,
  onRouteChanged,
  icon
}: {
  host: HostProfile
  onRouteChanged: (hostId: string) => void
  icon: (Icon: typeof Wifi, active?: boolean) => ReactNode
}) {
  const styles = useThemedStyles(stylesSheet)
  const t = useMobileTranslation()
  const choices = hostRouteChoices(host)
  const picked = usableHostRoute(host, useHostRoute(host.id))
  const [first] = choices
  if (!first) {
    return null
  }
  const pick = (route: HostRoute) => {
    if (route === picked) {
      return
    }
    triggerSelection()
    void setHostRoute(host.id, route).then(() => onRouteChanged(host.id))
  }
  return (
    <View>
      <SectionHeader title={t('home.computers.connectWith', 'Connect with')} first />
      <ListGroup separatorInset={LIST_LEADING_INSET}>
        <ListRow
          key="automatic"
          title={t('home.computers.automatic', 'Automatic')}
          value={t('home.computers.triesFirst', '{{route}} first', {
            route: mobileConnectionPathLabel(first.route, t)
          })}
          leading={icon(Split, picked === 'automatic')}
          selected={picked === 'automatic'}
          onPress={() => pick('automatic')}
        />
        {choices.map(({ route, endpoint }) => (
          <ListRow
            key={route}
            title={mobileConnectionPathLabel(route, t)}
            value={
              endpoint
                ? hostEndpointLabel(endpoint, t)
                : t('home.computers.fromAnywhere', 'From anywhere')
            }
            leading={icon(ROUTE_ICONS[route], picked === route)}
            selected={picked === route}
            onPress={() => pick(route)}
          />
        ))}
      </ListGroup>
      <Text style={styles.note}>
        {picked === 'automatic'
          ? host.relay
            ? t(
                'home.computers.automaticNote',
                'Uses the closest way in, and moves over by itself when you change networks.'
              )
            : t(
                'home.computers.pairAgainNote',
                'Connects on the same Wi-Fi or Tailscale. To connect from anywhere, pair again from Settings, Mobile on your computer.'
              )
          : t(
              'home.computers.pinnedNote',
              'Only this way is used. If it can’t be reached, the computer shows as offline.'
            )}
      </Text>
    </View>
  )
}

const stylesSheet = themedStyleSheet((colors) => ({
  sheet: { gap: spacing.lg, paddingBottom: spacing.lg },
  header: { alignItems: 'center', gap: spacing.xxs, paddingHorizontal: spacing.lg },
  title: {
    ...type.detailTitle,
    color: colors.textPrimary,
    textAlign: 'center',
    marginTop: spacing.sm
  },
  status: { flexDirection: 'row', alignItems: 'center', gap: spacing.xsm },
  dot: { width: 7, height: 7, borderRadius: radii.pill },
  line: { ...type.rowSubtitle, color: colors.textSecondary, textAlign: 'center' },
  note: {
    ...type.footnote,
    color: colors.textMuted,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm
  }
}))
