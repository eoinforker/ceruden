import { View, Text, ActivityIndicator } from 'react-native'
import { Plus, Search } from 'lucide-react-native'
import { radii, spacing, type } from '../../theme/mobile-theme'
import { themedStyleSheet, useThemedStyles } from '../../theme/themed-styles'
import { useMobileColors } from '../../theme/use-mobile-color-scheme'
import { MobileAgentIcon } from '../../components/icons/MobileAgentIcon'
import {
  LIST_LEADING_INSET,
  ListGroup,
  ListRow,
  SectionHeader
} from '../../components/list/ListGroup'
import { composerInputStylesSheet } from '../../components/composer-input/composer-input-styles'
import { TextField } from '../../components/composer-input/TextField'
import { MOBILE_AGENT_CATALOG } from '../../agents/mobile-agent-catalog'
import type { TerminalQuickCommand } from '../../../../src/shared/terminal/quick-commands/terminal-quick-command-types'
import type { TuiAgent } from '../../../../src/shared/agent-launch/catalog/tui-agent'
import { supportsTerminalAgentQuickCommand } from '../../../../src/shared/terminal/quick-commands/terminal-quick-commands'
import { QuickCommandRow } from './QuickCommandRow'
import { useMobileTranslation } from '../../i18n/use-mobile-translation'

export const QUICK_COMMAND_SUPPORTED_AGENTS = MOBILE_AGENT_CATALOG.filter((entry) =>
  supportsTerminalAgentQuickCommand(entry.id)
)

export const QUICK_COMMAND_SEARCH_QUERY_MAX_LENGTH = 2048

type ListProps = {
  repoCommands: TerminalQuickCommand[]
  globalCommands: TerminalQuickCommand[]
  totalCount: number
  query: string
  loading: boolean
  disabled: boolean
  error: string | null
  onQueryChange: (value: string) => void
  onLaunch: (command: TerminalQuickCommand) => void
  onEdit: (command: TerminalQuickCommand) => void
  onDelete: (command: TerminalQuickCommand) => void
  onAdd: () => void
}

export function QuickCommandsList({
  repoCommands,
  globalCommands,
  totalCount,
  query,
  loading,
  disabled,
  error,
  onQueryChange,
  onLaunch,
  onEdit,
  onDelete,
  onAdd
}: ListProps) {
  const composerInputStyles = useThemedStyles(composerInputStylesSheet)
  const colors = useMobileColors()
  const styles = useThemedStyles(stylesSheet)
  const t = useMobileTranslation()
  const hasVisible = repoCommands.length + globalCommands.length > 0
  // Why: keep an active filter clearable if a delete or paired desktop edit
  // leaves only one command while the sheet is open.
  const showSearch = totalCount > 1 || query.length > 0
  return (
    <View style={styles.listBody}>
      {showSearch ? (
        <TextField
          leading={<Search size={16} color={colors.textMuted} />}
          style={composerInputStyles.filledField}
          value={query}
          onChangeText={onQueryChange}
          placeholder={t('session.quickCommandsList.searchPlaceholder', 'Search quick commands')}
          autoCapitalize="none"
          autoCorrect={false}
          // Why: bound pasted text before it reaches the per-keystroke JS
          // search path; useful queries are far smaller than this budget.
          maxLength={QUICK_COMMAND_SEARCH_QUERY_MAX_LENGTH}
        />
      ) : null}

      {error ? <Text style={styles.error}>{error}</Text> : null}

      {loading && !hasVisible ? (
        <ActivityIndicator style={styles.loading} color={colors.textSecondary} />
      ) : null}

      {!loading && totalCount === 0 ? (
        <Text style={styles.empty}>
          {t(
            'session.quickCommandsList.emptyState',
            'Save a command or prompt to run with one tap.'
          )}
        </Text>
      ) : null}

      {!loading && totalCount > 0 && !hasVisible ? (
        <Text style={styles.empty}>
          {t('session.quickCommandsList.noMatches', 'No matching quick commands.')}
        </Text>
      ) : null}

      {repoCommands.length > 0 ? (
        <QuickCommandGroup
          label={t('session.quickCommandsList.projectGroup', 'This project')}
          commands={repoCommands}
          onLaunch={onLaunch}
          onEdit={onEdit}
          onDelete={onDelete}
          disabled={disabled}
        />
      ) : null}

      {globalCommands.length > 0 ? (
        <QuickCommandGroup
          label={t('session.quickCommandsList.globalGroup', 'Global')}
          commands={globalCommands}
          onLaunch={onLaunch}
          onEdit={onEdit}
          onDelete={onDelete}
          disabled={disabled}
        />
      ) : null}

      <ListGroup>
        <ListRow
          title={t('session.quickCommandsList.newCommand', 'New quick command')}
          leading={<Plus size={18} color={colors.textSecondary} strokeWidth={2} />}
          disabled={disabled}
          onPress={onAdd}
        />
      </ListGroup>
    </View>
  )
}

function QuickCommandGroup({
  label,
  commands,
  onLaunch,
  onEdit,
  onDelete,
  disabled
}: {
  label: string
  commands: TerminalQuickCommand[]
  onLaunch: (command: TerminalQuickCommand) => void
  onEdit: (command: TerminalQuickCommand) => void
  onDelete: (command: TerminalQuickCommand) => void
  disabled: boolean
}) {
  const styles = useThemedStyles(stylesSheet)
  return (
    <View>
      <SectionHeader title={label} first />
      <View style={styles.group}>
        {commands.map((command, index) => (
          <QuickCommandRow
            key={command.id}
            command={command}
            first={index === 0}
            onLaunch={onLaunch}
            onEdit={onEdit}
            onDelete={onDelete}
            disabled={disabled}
          />
        ))}
      </View>
    </View>
  )
}

export function QuickCommandAgentPicker({
  selected,
  onSelect
}: {
  selected: TuiAgent | null
  onSelect: (agent: TuiAgent) => void
}) {
  return (
    <ListGroup separatorInset={LIST_LEADING_INSET}>
      {QUICK_COMMAND_SUPPORTED_AGENTS.map((agent) => (
        <ListRow
          key={agent.id}
          title={agent.label}
          leading={<MobileAgentIcon agentId={agent.id} size={18} />}
          selected={selected === agent.id}
          onPress={() => onSelect(agent.id)}
        />
      ))}
    </ListGroup>
  )
}

const stylesSheet = themedStyleSheet((colors) => ({
  listBody: { gap: spacing.sm, paddingBottom: spacing.sm },
  error: { ...type.footnote, color: colors.statusRed, paddingHorizontal: spacing.lg },
  loading: { paddingVertical: spacing.lg },
  empty: {
    ...type.footnote,
    color: colors.textSecondary,
    textAlign: 'center',
    paddingVertical: spacing.lg
  },
  group: { backgroundColor: colors.sheetGroup, borderRadius: radii.surface, overflow: 'hidden' }
}))
