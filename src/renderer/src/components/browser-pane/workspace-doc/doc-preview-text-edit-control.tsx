import { Check, TextCursorInput } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { DropdownMenuItem } from '@/components/ui/dropdown-menu'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useTranslate } from '@/i18n/use-translate'
import type { BrowserChromeOverflowMenuProps } from '../assemble-chrome/toolbar/browser-chrome-toolbar'

export type DocPreviewTextEditControl = {
  active: boolean
  disabled: boolean
  onToggle: () => void
}

export function DocPreviewTextEditButton({
  active,
  disabled,
  onToggle
}: DocPreviewTextEditControl): React.JSX.Element {
  const t = useTranslate()
  const label = t('browser.docTextEdit.toggle', 'Edit text')
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        {/* Why: wrap in a span so the tooltip still fires when disabled. */}
        <span className="inline-flex">
          <Button
            size="icon-xs"
            variant={active ? 'default' : 'muted-field-icon'}
            onClick={onToggle}
            disabled={disabled && !active}
            aria-label={label}
            aria-pressed={active}
          >
            <TextCursorInput className="size-3.5" />
          </Button>
        </span>
      </TooltipTrigger>
      <TooltipContent side="bottom" sideOffset={4}>
        {active ? t('browser.docTextEdit.done', 'Done editing text (Esc)') : label}
      </TooltipContent>
    </Tooltip>
  )
}

export function DocPreviewTextEditMenuItem({
  textEdit,
  overflow
}: {
  textEdit: DocPreviewTextEditControl
  overflow: Pick<BrowserChromeOverflowMenuProps, 'deferUntilClose'>
}): React.JSX.Element {
  const t = useTranslate()
  return (
    <DropdownMenuItem
      role="menuitemcheckbox"
      aria-checked={textEdit.active}
      disabled={textEdit.disabled && !textEdit.active}
      // The page takes the keyboard, so the menu must be gone first.
      onSelect={() => overflow.deferUntilClose(textEdit.onToggle)}
    >
      {/* Why the colour: the icon's own class name reads as a text colour, which skips the menu's. */}
      <TextCursorInput className="size-3.5 text-muted-foreground" />
      {t('browser.docTextEdit.toggle', 'Edit text')}
      {textEdit.active ? <Check className="ml-auto size-3.5 text-foreground" /> : null}
    </DropdownMenuItem>
  )
}

/** Sits over the page until the first edit; it never takes a click from the text under it. */
export function DocPreviewTextEditHint(): React.JSX.Element {
  const t = useTranslate()
  return (
    <div className="pointer-events-none absolute inset-x-3 bottom-3 z-10 flex justify-center">
      <p
        role="status"
        className="rounded-md border border-border bg-popover px-3 py-1.5 text-xs text-popover-foreground shadow-floating"
      >
        {t(
          'browser.docTextEdit.hint',
          'Click any text to change it. Enter saves to the file, Esc cancels.'
        )}
      </p>
    </div>
  )
}
