import { useEffect, useRef, useState, type RefObject } from 'react'
import { Ellipsis, X } from 'lucide-react'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useTranslate } from '@/i18n/use-translate'
import { restoreFocusOnClose } from '@/lib/overlay-interaction/overlay-focus-ownership'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { getIndexedReposById } from '@/store/repos/repository-catalog-index'
import { getRepoIdFromWorktreeId } from '../../../../../shared/worktree/id'
import { FLOATING_TERMINAL_WORKTREE_ID } from '../../../../../shared/workspace/identity/floating-workspace-id'
import { useNativeChatQuickCommandsMenu } from '../../native-chat/pane/actions/use-native-chat-quick-commands-menu'
import { focusStripActionsReturnTarget } from './strip-actions-return-focus'
import { isGroupFocusedInStore } from './is-group-focused-in-store'
import { TabWindowMenuItems } from '../../tab-bar/pane-actions/TabWindowMenuItems'
import {
  useTabWindowMenuModel,
  type TabWindowMenuModel
} from '../../tab-bar/pane-actions/tab-window-menu-model'

type TabGroupPaneActionsMenuProps = {
  isFocused: boolean
  onCloseGroup?: () => void
  hasQuickCommandsTarget?: boolean
  open?: boolean
  onOpenChange?: (next: boolean) => void
  worktreeId: string
  groupId: string
  /** The strip's quick-command slot; when a narrow strip hides it, this menu offers quick commands instead. */
  quickCommandsSlotRef: RefObject<HTMLElement | null>
}

function PaneActionsMenuBody({
  quickCommandsMenu,
  hasQuickCommands,
  windowModel,
  hasWindowItems,
  onCloseGroup
}: {
  quickCommandsMenu: React.ReactNode
  hasQuickCommands: boolean
  windowModel: TabWindowMenuModel | null
  hasWindowItems: boolean
  onCloseGroup?: () => void
}): React.JSX.Element {
  const t = useTranslate()
  return (
    <>
      {hasQuickCommands ? quickCommandsMenu : null}
      {windowModel && hasWindowItems ? (
        <>
          {hasQuickCommands ? <DropdownMenuSeparator /> : null}
          <TabWindowMenuItems model={windowModel} menuKind="dropdown" />
        </>
      ) : null}
      {onCloseGroup ? (
        <>
          {hasQuickCommands || hasWindowItems ? <DropdownMenuSeparator /> : null}
          <DropdownMenuItem variant="destructive" onSelect={() => onCloseGroup()}>
            <X className="size-4" />
            {t('auto.components.tab.group.TabGroupPanel.closePaneColumn', 'Close split pane')}
          </DropdownMenuItem>
        </>
      ) : null}
    </>
  )
}

function isSlotHidden(slot: HTMLElement | null): boolean {
  return Boolean(
    slot && slot.childElementCount > 0 && getComputedStyle(slot).visibility === 'hidden'
  )
}

export function TabGroupPaneActionsMenu({
  isFocused,
  onCloseGroup,
  hasQuickCommandsTarget = true,
  open: controlledOpen,
  onOpenChange: onControlledOpenChange,
  worktreeId,
  groupId,
  quickCommandsSlotRef
}: TabGroupPaneActionsMenuProps): React.JSX.Element {
  const t = useTranslate()
  const [uncontrolledOpen, setUncontrolledOpen] = useState(false)
  const requestedOpen = controlledOpen ?? uncontrolledOpen
  // Why: the strip stays mounted when focus or the workspace moves away; never show it for a stale group.
  const open = requestedOpen && isFocused
  const setOpen = onControlledOpenChange ?? setUncontrolledOpen
  const [offerQuickCommandsSubmenu, setOfferQuickCommandsSubmenu] = useState(false)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const quickCommandsRepoId = useAppStoreKey('repos', (repos) => {
    if (!hasQuickCommandsTarget || worktreeId === FLOATING_TERMINAL_WORKTREE_ID) {
      return null
    }
    const candidate = getRepoIdFromWorktreeId(worktreeId)
    return candidate ? (getIndexedReposById(repos, candidate)[0]?.id ?? null) : null
  })
  const windowModel = useTabWindowMenuModel({ worktreeId, tabId: null, groupId, scope: 'group' })
  const quickCommands = useNativeChatQuickCommandsMenu(
    hasQuickCommandsTarget ? { worktreeId, groupId } : undefined,
    () => setOpen(false),
    (event) => {
      // The menu row that opened the editor is gone, so Radix would drop focus on body.
      restoreFocusOnClose(event, () => {
        requestAnimationFrame(() =>
          focusStripActionsReturnTarget({
            trigger: triggerRef.current,
            stillOwned: () => isGroupFocusedInStore(worktreeId, groupId)
          })
        )
      })
    },
    offerQuickCommandsSubmenu ? 'submenu' : 'add-only'
  )
  const hasQuickCommands = Boolean(quickCommands.menu && quickCommandsRepoId)
  const hasWindowItems =
    windowModel !== null && (windowModel.canMoveToNewWindow || windowModel.destinations.length > 0)
  const hasAnyMenuItems = hasQuickCommands || hasWindowItems || Boolean(onCloseGroup)
  const handleOpenChange = (next: boolean): void => {
    // Why: the menu renders in a portal, so check the strip's container-query result when it opens.
    setOfferQuickCommandsSubmenu(next ? isSlotHidden(quickCommandsSlotRef.current) : false)
    setOpen(next)
  }
  useEffect(() => {
    if ((!isFocused || !hasAnyMenuItems) && requestedOpen) {
      setOpen(false)
    }
  }, [hasAnyMenuItems, isFocused, requestedOpen, setOpen])

  // Close the portaled menu if CSS hides its trigger while open (e.g. widening a narrow single pane),
  // and offer quick commands once they arrive in the slot a narrow strip hides.
  useEffect(() => {
    if (!open || typeof ResizeObserver === 'undefined') {
      return
    }
    const trigger = triggerRef.current
    if (!trigger) {
      return
    }
    const slot = quickCommandsSlotRef.current
    const sync = (): void => {
      if (trigger.checkVisibility?.() === false) {
        setOpen(false)
        return
      }
      setOfferQuickCommandsSubmenu(isSlotHidden(slot))
    }
    sync()
    const observer = new ResizeObserver(sync)
    observer.observe(trigger)
    if (slot) {
      observer.observe(slot)
    }
    return () => observer.disconnect()
  }, [open, setOpen, quickCommandsSlotRef])

  if (!hasAnyMenuItems) {
    return <>{quickCommands.dialog}</>
  }

  return (
    <>
      <Tooltip>
        <DropdownMenu modal={false} open={open} onOpenChange={handleOpenChange}>
          <TooltipTrigger asChild>
            <DropdownMenuTrigger asChild>
              <button
                ref={triggerRef}
                type="button"
                data-pane-actions-menu-trigger=""
                aria-label={t('auto.components.tab.group.TabGroupPanel.9acaf92093', 'Pane actions')}
                onClick={(event) => {
                  event.stopPropagation()
                }}
                className="my-auto flex size-6 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-accent/50 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              >
                <Ellipsis className="size-4" />
              </button>
            </DropdownMenuTrigger>
          </TooltipTrigger>
          <DropdownMenuContent
            align="end"
            side="bottom"
            sideOffset={4}
            onCloseAutoFocus={(event) => {
              if (!isFocused || triggerRef.current?.checkVisibility?.() === false) {
                event.preventDefault()
              }
            }}
          >
            <PaneActionsMenuBody
              quickCommandsMenu={open ? quickCommands.menu : null}
              hasQuickCommands={hasQuickCommands}
              windowModel={windowModel}
              hasWindowItems={hasWindowItems}
              onCloseGroup={onCloseGroup}
            />
          </DropdownMenuContent>
        </DropdownMenu>
        <TooltipContent side="bottom" sideOffset={6}>
          {t('auto.components.tab.group.TabGroupPanel.9acaf92093', 'Pane actions')}
        </TooltipContent>
      </Tooltip>
      {quickCommands.dialog}
    </>
  )
}
