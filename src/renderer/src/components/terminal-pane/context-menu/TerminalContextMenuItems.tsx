import { useMemo } from 'react'
import {
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger
} from '@/components/ui/dropdown-menu'
import type { TerminalContextMenuProps } from './TerminalContextMenu'
import {
  Clipboard,
  Copy,
  Eraser,
  GitFork,
  Maximize2,
  MessageSquare,
  Minimize2,
  PanelBottomClose,
  PanelsTopLeft,
  Quote,
  PanelRightClose,
  Pencil,
  RotateCcw,
  SquareTerminal,
  TextSelect,
  X
} from 'lucide-react'
import {
  formatOptionalPrimaryShortcutLabel,
  formatPrimaryShortcutLabel
} from '@/lib/keyboard/useShortcutLabel'
import { useTranslate } from '@/i18n/use-translate'
import { AgentSessionContinuationMenuItem } from '../../agent-session-continuation/AgentSessionContinuationMenuItem'
import { AgentSessionContextCopyMenuItem } from '../clipboard/AgentSessionContextCopyMenuItem'
import { ClearPaneTitleMenuItem } from '../titles/ClearPaneTitleMenuItem'
import { TerminalQuickCommandsSubmenu } from '../quick-commands/TerminalQuickCommandsSubmenu'
import { AddToChatSubmenu } from '../../native-chat/selection-quotes/AddToChatMenu'
import { CopyCerudenIdMenuItem } from '../../native-chat/pane/actions/NativeChatCopyCerudenSessionIdMenuItem'

// Build menu rows only when Radix mounts the open content, after terminal activation.
export function TerminalContextMenuItems({
  onOpenChange,
  canClosePane,
  closePaneLabel,
  canExpandPane,
  menuPaneIsExpanded,
  onCopy,
  addToChat,
  onSelectAll,
  onPaste,
  onSplitRight,
  onSplitDown,
  keybindings,
  canEqualizePaneSizes,
  onEqualizePaneSizes,
  onClosePane,
  onClearScreen,
  onResetTerminal,
  canContinueAgentSessionInNewSession,
  onContinueAgentSessionInNewSession,
  onForkAgentSession,
  canToggleNativeChat,
  isNativeChatView,
  onToggleNativeChat,
  canResumeInNewNativeChat,
  onResumeInNewNativeChat,
  onCopyAgentSessionContext,
  quickCommandHosts,
  quickCommandHostLoadFailed,
  quickCommandHostOwnershipPending,
  quickCommandRepoLabel,
  onQuickCommand,
  onAddQuickCommand,
  onToggleExpand,
  onSetTitle,
  onClearPaneTitle,
  canClearPaneTitle,
  onCopyTerminalId,
  onCopyPaneId,
  canCopyAgentSessionId,
  onCopyAgentSessionId,
  agentIdCopy
}: TerminalContextMenuProps): React.JSX.Element {
  const t = useTranslate()
  // Why: one primary binding prevents Windows/Linux shortcut labels from forcing row wraps.
  const shortcuts = useMemo(
    () => ({
      copy: formatPrimaryShortcutLabel('terminal.copySelection', keybindings),
      selectAll: formatPrimaryShortcutLabel('terminal.selectAll', keybindings),
      paste: formatPrimaryShortcutLabel('terminal.paste', keybindings),
      splitRight: formatPrimaryShortcutLabel('terminal.splitRight', keybindings),
      splitDown: formatPrimaryShortcutLabel('terminal.splitDown', keybindings),
      equalize: formatPrimaryShortcutLabel('terminal.equalizePaneSizes', keybindings),
      expand: formatPrimaryShortcutLabel('terminal.expandPane', keybindings),
      setTitle: formatPrimaryShortcutLabel('terminal.setTitle', keybindings),
      clearPaneTitle: formatPrimaryShortcutLabel('terminal.clearPaneTitle', keybindings),
      copySessionId: formatOptionalPrimaryShortcutLabel('terminal.copySessionId', keybindings),
      close: formatPrimaryShortcutLabel('terminal.closePane', keybindings),
      nativeChat: formatOptionalPrimaryShortcutLabel('terminal.toggleNativeChat', keybindings)
    }),
    [keybindings]
  )
  const showEqualizeShortcut = shortcuts.equalize !== 'Unassigned'
  const showSetTitleShortcut = shortcuts.setTitle !== 'Unassigned'
  const showClearPaneTitleShortcut = shortcuts.clearPaneTitle !== 'Unassigned'
  const hasActiveAgentSession =
    canContinueAgentSessionInNewSession ||
    canCopyAgentSessionId ||
    Boolean(agentIdCopy) ||
    canToggleNativeChat ||
    canResumeInNewNativeChat
  return (
    <>
      <DropdownMenuItem onSelect={onCopy}>
        <Copy />
        {t('auto.components.terminal.pane.TerminalContextMenu.f3eeb1de13', 'Copy')}
        <DropdownMenuShortcut>{shortcuts.copy}</DropdownMenuShortcut>
      </DropdownMenuItem>
      {addToChat ? (
        <AddToChatSubmenu {...addToChat} launchSource="terminal_context_menu" />
      ) : (
        <DropdownMenuItem disabled>
          <Quote />
          {t('components.native-chat.addSelectionToChat', 'Add to chat')}
        </DropdownMenuItem>
      )}
      <DropdownMenuItem onSelect={onSelectAll}>
        <TextSelect />
        {t('auto.components.terminal.pane.TerminalContextMenu.selectAll', 'Select all')}
        <DropdownMenuShortcut>{shortcuts.selectAll}</DropdownMenuShortcut>
      </DropdownMenuItem>
      <DropdownMenuItem onSelect={onPaste}>
        <Clipboard />
        {t('auto.components.terminal.pane.TerminalContextMenu.0a917b591a', 'Paste')}
        <DropdownMenuShortcut>{shortcuts.paste}</DropdownMenuShortcut>
      </DropdownMenuItem>
      <TerminalQuickCommandsSubmenu
        hosts={quickCommandHosts}
        hostLoadFailed={quickCommandHostLoadFailed}
        hostOwnershipPending={quickCommandHostOwnershipPending}
        repoLabel={quickCommandRepoLabel}
        onRun={onQuickCommand}
        onClose={() => onOpenChange(false)}
        onAdd={onAddQuickCommand}
      />
      {canContinueAgentSessionInNewSession ? (
        <AgentSessionContinuationMenuItem onSelect={onContinueAgentSessionInNewSession} />
      ) : null}
      {hasActiveAgentSession ? (
        <DropdownMenuItem onSelect={onForkAgentSession}>
          <GitFork />
          {t('auto.components.terminal.pane.TerminalContextMenu.8a7ddb8b8a', 'Fork agent session…')}
        </DropdownMenuItem>
      ) : null}
      <AgentSessionContextCopyMenuItem onSelect={onCopyAgentSessionContext} />
      {canToggleNativeChat ? (
        <DropdownMenuItem onSelect={onToggleNativeChat}>
          {isNativeChatView ? <SquareTerminal /> : <MessageSquare />}
          {isNativeChatView
            ? t(
                'components.tab.bar.SortableTabContextMenu.switchToTerminalView',
                'Continue in terminal'
              )
            : t('components.tab.bar.SortableTabContextMenu.switchToChatView', 'Continue in chat')}
          {shortcuts.nativeChat ? (
            <DropdownMenuShortcut>{shortcuts.nativeChat}</DropdownMenuShortcut>
          ) : null}
        </DropdownMenuItem>
      ) : canResumeInNewNativeChat ? (
        <DropdownMenuItem onSelect={onResumeInNewNativeChat}>
          <MessageSquare />
          {t('components.tab.bar.SortableTabContextMenu.switchToChatView', 'Continue in chat')}
        </DropdownMenuItem>
      ) : null}
      <DropdownMenuSeparator />
      <DropdownMenuItem className="whitespace-nowrap" onSelect={onSplitRight}>
        <PanelRightClose />
        {t('auto.components.terminal.pane.TerminalContextMenu.20e565d865', 'Split terminal right')}
        <DropdownMenuShortcut>{shortcuts.splitRight}</DropdownMenuShortcut>
      </DropdownMenuItem>
      <DropdownMenuItem className="whitespace-nowrap" onSelect={onSplitDown}>
        <PanelBottomClose />
        {t('auto.components.terminal.pane.TerminalContextMenu.98bccf4fa2', 'Split terminal down')}
        <DropdownMenuShortcut>{shortcuts.splitDown}</DropdownMenuShortcut>
      </DropdownMenuItem>
      {canEqualizePaneSizes && (
        <DropdownMenuItem onSelect={onEqualizePaneSizes}>
          <PanelsTopLeft />
          {t('auto.components.terminal.pane.TerminalContextMenu.06c2b0f043', 'Equalize pane sizes')}
          {showEqualizeShortcut ? (
            <DropdownMenuShortcut>{shortcuts.equalize}</DropdownMenuShortcut>
          ) : null}
        </DropdownMenuItem>
      )}
      {canExpandPane && (
        <DropdownMenuItem onSelect={onToggleExpand}>
          {menuPaneIsExpanded ? <Minimize2 /> : <Maximize2 />}
          {menuPaneIsExpanded
            ? t('auto.components.terminal.pane.TerminalContextMenu.df766809e0', 'Collapse pane')
            : t('auto.components.terminal.pane.TerminalContextMenu.925f49f210', 'Expand pane')}
          <DropdownMenuShortcut>{shortcuts.expand}</DropdownMenuShortcut>
        </DropdownMenuItem>
      )}
      <DropdownMenuSeparator />
      <DropdownMenuItem
        onSelect={() => {
          // Close focus guards before opening the title editor overlay.
          onOpenChange(false)
          onSetTitle()
        }}
      >
        <Pencil />
        {t('auto.components.terminal.pane.TerminalContextMenu.39809d152f', 'Set title…')}
        {showSetTitleShortcut ? (
          <DropdownMenuShortcut>{shortcuts.setTitle}</DropdownMenuShortcut>
        ) : null}
      </DropdownMenuItem>
      {canClearPaneTitle ? (
        <ClearPaneTitleMenuItem
          onSelect={onClearPaneTitle}
          shortcut={showClearPaneTitleShortcut ? shortcuts.clearPaneTitle : undefined}
        />
      ) : null}
      <DropdownMenuSub>
        <DropdownMenuSubTrigger>
          <Copy />
          {t('components.contextMenu.copyId', 'Copy ID')}
        </DropdownMenuSubTrigger>
        <DropdownMenuSubContent>
          {canCopyAgentSessionId ? (
            <DropdownMenuItem onSelect={onCopyAgentSessionId}>
              <Copy />
              {t('components.terminalPane.TerminalContextMenu.copySessionId', 'Copy session ID')}
              {shortcuts.copySessionId ? (
                <DropdownMenuShortcut>{shortcuts.copySessionId}</DropdownMenuShortcut>
              ) : null}
            </DropdownMenuItem>
          ) : null}
          {agentIdCopy ? (
            <CopyCerudenIdMenuItem
              resolveCerudenSessionId={agentIdCopy.resolve}
              onSettled={agentIdCopy.focusPane}
              copy={{
                label: t(
                  'components.terminalPane.TerminalContextMenu.copyCerudenSessionId',
                  'Copy Ceruden session ID'
                ),
                tooltip: t(
                  'components.terminalPane.TerminalContextMenu.cerudenSessionIdTooltip',
                  "Ceruden's ID for this agent, separate from the agent CLI's own session ID. Agents use it to refer to each other through Ceruden."
                ),
                copied: t(
                  'components.terminalPane.TerminalContextMenu.cerudenSessionIdCopied',
                  'Ceruden session ID copied'
                ),
                failed: t(
                  'components.terminalPane.TerminalContextMenu.cerudenSessionIdCopyFailed',
                  'Unable to copy Ceruden session ID'
                )
              }}
            />
          ) : null}
          <DropdownMenuItem onSelect={onCopyTerminalId}>
            <Copy />
            {t(
              'auto.components.terminal.pane.TerminalContextMenu.copyTerminalId',
              'Copy terminal ID'
            )}
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={onCopyPaneId}>
            <Copy />
            {t('auto.components.terminal.pane.TerminalContextMenu.2cf85a6a55', 'Copy pane ID')}
          </DropdownMenuItem>
        </DropdownMenuSubContent>
      </DropdownMenuSub>
      {canClosePane && (
        <>
          <DropdownMenuSeparator />
          <DropdownMenuItem variant="destructive" onSelect={onClosePane}>
            <X />
            {closePaneLabel}
            <DropdownMenuShortcut>{shortcuts.close}</DropdownMenuShortcut>
          </DropdownMenuItem>
        </>
      )}
      <DropdownMenuSeparator />
      <DropdownMenuItem onSelect={onClearScreen}>
        <Eraser />
        {t('auto.components.terminal.pane.TerminalContextMenu.b4cdd9314e', 'Clear screen')}
      </DropdownMenuItem>
      <DropdownMenuItem onSelect={onResetTerminal}>
        <RotateCcw />
        {t('auto.components.terminal.pane.TerminalContextMenu.resetTerminal', 'Reset terminal')}
      </DropdownMenuItem>
    </>
  )
}
