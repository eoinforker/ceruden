import type { ReactNode } from 'react'
import { Copy } from 'lucide-react'
import { toast } from 'sonner'
import {
  DropdownMenuItem,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger
} from '@/components/ui/dropdown-menu'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useTranslate } from '@/i18n/use-translate'

export type CopyCerudenIdMenuItemCopy = {
  label: string
  tooltip: string
  copied: string
  failed: string
}

// Module level: React Compiler can't lower try/catch/finally inside a component.
async function copyCerudenId(
  resolveCerudenSessionId: () => Promise<string | null>,
  copy: CopyCerudenIdMenuItemCopy,
  onSettled: (() => void) | undefined
): Promise<void> {
  try {
    const cerudenSessionId = await resolveCerudenSessionId()
    if (cerudenSessionId) {
      await window.api.ui.writeClipboardText(cerudenSessionId)
      toast.success(copy.copied)
    } else {
      toast.error(copy.failed)
    }
  } catch {
    toast.error(copy.failed)
  } finally {
    onSettled?.()
  }
}

/** Copies a Ceruden id the host resolves at click, `ceruden_session_id:<id>`; null resolves as a failure. */
export function CopyCerudenIdMenuItem({
  resolveCerudenSessionId,
  copy,
  onSettled
}: {
  resolveCerudenSessionId: () => Promise<string | null>
  copy: CopyCerudenIdMenuItemCopy
  onSettled?: () => void
}): React.JSX.Element {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <DropdownMenuItem
          onSelect={() => void copyCerudenId(resolveCerudenSessionId, copy, onSettled)}
        >
          <Copy />
          {copy.label}
        </DropdownMenuItem>
      </TooltipTrigger>
      <TooltipContent side="right" sideOffset={8} className="max-w-[220px]">
        {copy.tooltip}
      </TooltipContent>
    </Tooltip>
  )
}

/** Copies the chat's Ceruden session ID from the host: `ceruden_session_id:<root>`, which `/clear` keeps. */
export function NativeChatCopyCerudenSessionIdMenuItem({
  resolveCerudenSessionId
}: {
  resolveCerudenSessionId: () => Promise<string | null>
}): React.JSX.Element {
  const t = useTranslate()
  return (
    <CopyCerudenIdMenuItem
      resolveCerudenSessionId={resolveCerudenSessionId}
      copy={{
        label: t(
          'components.native-chat.contextMenu.copyCerudenSessionId',
          'Copy Ceruden session ID'
        ),
        tooltip: t(
          'components.native-chat.contextMenu.cerudenSessionIdTooltip',
          "Ceruden's ID for this chat, separate from the agent CLI's own session ID. Agents use it to refer to each other through Ceruden."
        ),
        copied: t(
          'components.native-chat.contextMenu.cerudenSessionIdCopied',
          'Ceruden session ID copied'
        ),
        failed: t(
          'components.native-chat.contextMenu.cerudenSessionIdCopyFailed',
          'Unable to copy Ceruden session ID'
        )
      }}
    />
  )
}

/** Always nests debug ID copy actions under Copy ID so top-level chat menus stay uncluttered. */
export function NativeChatCopyIdSubmenu({
  children,
  resolveCerudenSessionId
}: {
  children?: ReactNode
  resolveCerudenSessionId?: () => Promise<string | null>
}): React.JSX.Element {
  const t = useTranslate()
  return (
    <DropdownMenuSub>
      <DropdownMenuSubTrigger>
        <Copy />
        {t('components.contextMenu.copyId', 'Copy ID')}
      </DropdownMenuSubTrigger>
      <DropdownMenuSubContent>
        {children}
        {resolveCerudenSessionId ? (
          <NativeChatCopyCerudenSessionIdMenuItem
            resolveCerudenSessionId={resolveCerudenSessionId}
          />
        ) : null}
      </DropdownMenuSubContent>
    </DropdownMenuSub>
  )
}
