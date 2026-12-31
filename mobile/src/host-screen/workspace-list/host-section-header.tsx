import { memo } from 'react'
import { ActivityIndicator, View } from 'react-native'
import { Pin } from 'lucide-react-native'
import { SectionHeader } from '../../components/list/ListGroup'
import { MobileRepoIcon } from '../../components/icons/MobileRepoIcon'
import { useMobileColors } from '../../theme/use-mobile-color-scheme'
import type { Section } from '../../worktree/workspace-list/workspace-list-types'
import type { RepoLook } from '../catalog/host-repo-looks'
import { HomeListCell } from '../../home/HomeListCell'
import { homeListStylesSheet } from '../../home/home-list-styles'
import { spacing } from '../../theme/mobile-theme'
import { useThemedStyles } from '../../theme/themed-styles'
import { HostPendingCreationRow } from './host-pending-creation-row'
import { projectGroupHeaderIndent } from '../../worktree/project-sections/project-group-indent'

// Takes the header's own fields, not the section, so a poll that rebuilds sections skips unchanged headers.
export const HostSectionHeader = memo(function HostSectionHeader(props: {
  title: string
  icon: Section['icon']
  isProjectGroup: boolean | undefined
  projectGroupDepth: number | undefined
  pendingCreations: Section['pendingCreations']
  collapseKey: string
  collapsed: boolean
  count: number
  pending: boolean
  groupByRepo: boolean
  repoLook: RepoLook | null | undefined
  /** The section's rows follow, so its pending ones leave the card open under them. */
  hasRows: boolean
  /** Space above pending rows that have no title over them. */
  spaced?: boolean
  onToggle: (collapseKey: string) => void
}) {
  const colors = useMobileColors()
  const homeListStyles = useThemedStyles(homeListStylesSheet)
  const creations = props.pendingCreations ?? []
  const pendingCreations =
    creations.length > 0
      ? creations.map((creation, index) => (
          <HomeListCell
            key={creation.key}
            first={index === 0}
            last={!props.hasRows && index === creations.length - 1}
            style={index === 0 && props.spaced ? homeListStyles.headinglessGroup : undefined}
          >
            <HostPendingCreationRow creation={creation} />
          </HomeListCell>
        ))
      : null
  if (!props.title) {
    return pendingCreations ? <>{pendingCreations}</> : null
  }
  // A repo's own icon is the section's only repo colour once its rows hide the repo; a project
  // group (a folder of repos) has none.
  const icon =
    props.icon === 'pin' ? (
      <Pin size={12} color={colors.textMuted} />
    ) : props.groupByRepo && !props.isProjectGroup ? (
      <MobileRepoIcon
        repoIcon={props.repoLook?.icon ?? null}
        size={14}
        color={props.repoLook?.color ?? colors.textSecondary}
      />
    ) : undefined
  const indent = projectGroupHeaderIndent(props.projectGroupDepth)
  return (
    <>
      <View style={{ marginLeft: spacing.lg + indent, marginRight: spacing.lg }}>
        <SectionHeader
          title={props.title}
          count={props.count}
          accessibilityLabel={`${props.title}, ${props.count}`}
          icon={icon}
          trailing={
            props.pending ? <ActivityIndicator size="small" color={colors.textMuted} /> : undefined
          }
          expanded={!props.collapsed}
          onToggle={() => props.onToggle(props.collapseKey)}
        />
      </View>
      {pendingCreations}
    </>
  )
})
