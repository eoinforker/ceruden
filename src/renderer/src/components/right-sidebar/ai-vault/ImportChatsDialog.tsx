import { useId, useState } from 'react'
import { AlertCircle, CheckCircle2, ClipboardPaste, FileUp, Loader2 } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { DialogCancel, DialogError, DialogWarning } from '@/components/ui/dialog-parts'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Textarea } from '@/components/ui/textarea'
import { useTranslate, type Translate } from '@/i18n/use-translate'
import { runWithCleanup } from '@/lib/run-with-cleanup'
import {
  IMPORTED_CHAT_SOURCE_OPTIONS,
  isImportedChatSourceOption,
  type ImportChatsResult,
  type ImportedChatSourceOption
} from '../../../../../shared/imported-chats/types'

export const IMPORTED_CHATS_CHANGED_EVENT = 'ceruden-tools:imported-chats-changed'

type ImportTab = 'file' | 'paste'

export type ImportChatsDialogProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  onImported?: (result: ImportChatsResult) => void
  initialTab?: ImportTab
  initialSource?: ImportedChatSourceOption
  initialPasteText?: string
  initialResult?: ImportChatsResult | null
  initialError?: string | null
}

function sourceOptionLabel(option: ImportedChatSourceOption, t: Translate): string {
  switch (option) {
    case 'auto':
      return t('perient.import.sourceAuto', 'Auto-detect')
    case 'chatgpt':
      return t('perient.import.sourceChatgpt', 'ChatGPT (conversations.json / ZIP)')
    case 'claude':
      return t('perient.import.sourceClaude', 'Claude (conversations.json / ZIP)')
    case 'gemini':
      return t('perient.import.sourceGemini', 'Gemini Takeout (JSON / HTML)')
    case 'grok':
      return t('perient.import.sourceGrok', 'Grok (JSON)')
    case 'perplexity':
      return t('perient.import.sourcePerplexity', 'Perplexity (JSON / Markdown)')
    case 'librechat':
      return t('perient.import.sourceLibrechat', 'LibreChat (JSON)')
    case 'typingmind':
      return t('perient.import.sourceTypingmind', 'TypingMind (JSON)')
    case 'openrouter':
      return t('perient.import.sourceOpenrouter', 'OpenRouter (JSON)')
    case 'json':
      return t('perient.import.sourceJson', 'Generic JSON')
    case 'jsonl':
      return t('perient.import.sourceJsonl', 'JSONL (role / content)')
    case 'markdown':
      return t('perient.import.sourceMarkdown', 'Markdown transcript')
    case 'text':
      return t('perient.import.sourceText', 'Plain text')
  }
}

export function ImportChatsDialog({
  open,
  onOpenChange,
  onImported,
  initialTab = 'file',
  initialSource = 'auto',
  initialPasteText = '',
  initialResult = null,
  initialError = null
}: ImportChatsDialogProps): React.JSX.Element {
  const t = useTranslate()
  const sourceLabelId = useId()
  const pasteLabelId = useId()
  const [tab, setTab] = useState<ImportTab>(initialTab)
  const [source, setSource] = useState<ImportedChatSourceOption>(initialSource)
  const [pasteText, setPasteText] = useState(initialPasteText)
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<ImportChatsResult | null>(initialResult)
  const [error, setError] = useState<string | null>(initialError)

  function handleOpenChange(nextOpen: boolean): void {
    if (busy) {
      return
    }
    if (!nextOpen) {
      setError(initialError)
      setResult(initialResult)
      setPasteText(initialPasteText)
    }
    onOpenChange(nextOpen)
  }

  function finishImport(outcome: ImportChatsResult): void {
    if (outcome.canceled) {
      return
    }
    setResult(outcome)
    if (outcome.importedCount > 0) {
      window.dispatchEvent(new CustomEvent(IMPORTED_CHATS_CHANGED_EVENT))
      onImported?.(outcome)
    }
  }

  async function handlePickFiles(): Promise<void> {
    const pick = window.api?.aiVault?.pickAndImportChats
    if (!pick) {
      setError(
        t(
          'perient.import.desktopOnlyError',
          'Importing chat exports is only available in the desktop app.'
        )
      )
      return
    }
    setBusy(true)
    setError(null)
    setResult(null)
    await runWithCleanup(
      async () => {
        try {
          const outcome = await pick({ source })
          finishImport(outcome)
        } catch (caught) {
          setError(
            caught instanceof Error
              ? caught.message
              : t('perient.import.genericError', 'Could not import chats. Try again.')
          )
        }
      },
      () => {
        setBusy(false)
      }
    )
  }

  async function handleImportPaste(): Promise<void> {
    const importText = window.api?.aiVault?.importChatsFromText
    if (!importText) {
      setError(
        t(
          'perient.import.desktopOnlyError',
          'Importing chat exports is only available in the desktop app.'
        )
      )
      return
    }
    if (!pasteText.trim()) {
      setError(t('perient.import.pasteEmptyError', 'Paste a chat transcript before importing.'))
      return
    }
    setBusy(true)
    setError(null)
    setResult(null)
    await runWithCleanup(
      async () => {
        try {
          const outcome = await importText({ text: pasteText, source })
          finishImport(outcome)
          if (outcome.importedCount > 0) {
            setPasteText('')
          }
        } catch (caught) {
          setError(
            caught instanceof Error
              ? caught.message
              : t('perient.import.genericError', 'Could not import chats. Try again.')
          )
        }
      },
      () => {
        setBusy(false)
      }
    )
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent size="form" busy={busy} scrollable>
        <DialogHeader>
          <DialogTitle>{t('perient.import.dialogTitle', 'Import chats')}</DialogTitle>
          <DialogDescription>
            {t(
              'perient.import.dialogDescription',
              'Bring conversations from ChatGPT, Claude, Gemini, Grok, Perplexity, Markdown, JSONL, or pasted text into your local profile. Duplicates are skipped automatically.'
            )}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label id={sourceLabelId} htmlFor={`${sourceLabelId}-trigger`}>
              {t('perient.import.sourceLabel', 'Source format')}
            </Label>
            <Select
              value={source}
              disabled={busy}
              onValueChange={(value) => {
                if (isImportedChatSourceOption(value)) {
                  setSource(value)
                }
              }}
            >
              <SelectTrigger
                id={`${sourceLabelId}-trigger`}
                aria-labelledby={sourceLabelId}
                size="sm"
                className="w-full"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {IMPORTED_CHAT_SOURCE_OPTIONS.map((option) => (
                  <SelectItem key={option} value={option}>
                    {sourceOptionLabel(option, t)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <Tabs
            value={tab}
            onValueChange={(value) => {
              if (value === 'file' || value === 'paste') {
                setTab(value)
                setError(null)
              }
            }}
          >
            <TabsList size="sm" className="w-full">
              <TabsTrigger value="file" disabled={busy}>
                <FileUp className="size-3.5" />
                {t('perient.import.tabFile', 'From file')}
              </TabsTrigger>
              <TabsTrigger value="paste" disabled={busy}>
                <ClipboardPaste className="size-3.5" />
                {t('perient.import.tabPaste', 'Paste text')}
              </TabsTrigger>
            </TabsList>

            <TabsContent value="file" className="mt-2">
              <div className="flex flex-col items-start gap-2 rounded-md border border-border bg-muted/30 p-3">
                <p className="text-xs text-muted-foreground">
                  {t(
                    'perient.import.fileHint',
                    'Choose one or more .zip, .json, .jsonl, .md, .html, or .txt exports. Archives are checked inside the app up to 250 MB.'
                  )}
                </p>
                <Button
                  type="button"
                  size="sm"
                  disabled={busy}
                  onClick={() => void handlePickFiles()}
                >
                  {busy ? (
                    <Loader2 className="size-3.5 animate-spin" />
                  ) : (
                    <FileUp className="size-3.5" />
                  )}
                  {busy
                    ? t('perient.import.importing', 'Importing…')
                    : t('perient.import.chooseFiles', 'Choose files…')}
                </Button>
              </div>
            </TabsContent>

            <TabsContent value="paste" className="mt-2">
              <div className="space-y-1.5">
                <Label htmlFor={pasteLabelId}>
                  {t('perient.import.pasteLabel', 'Conversation text or export JSON')}
                </Label>
                <Textarea
                  id={pasteLabelId}
                  rows={7}
                  disabled={busy}
                  value={pasteText}
                  onChange={(event) => setPasteText(event.target.value)}
                  placeholder={t(
                    'perient.import.pastePlaceholder',
                    'Paste a transcript (for example ## User / ## Assistant or **You:** / **Assistant:**), JSONL, or exported JSON…'
                  )}
                />
              </div>
            </TabsContent>
          </Tabs>

          {result ? <ImportChatsSummary result={result} t={t} /> : null}
          {error ? <DialogError>{error}</DialogError> : null}
        </div>

        <DialogFooter>
          <DialogCancel>
            {result && result.importedCount > 0
              ? t('perient.import.done', 'Done')
              : t('perient.import.cancel', 'Cancel')}
          </DialogCancel>
          {tab === 'paste' ? (
            <Button
              type="button"
              size="sm"
              disabled={busy || pasteText.trim().length === 0}
              onClick={() => void handleImportPaste()}
            >
              {busy ? <Loader2 className="size-3.5 animate-spin" /> : null}
              {busy
                ? t('perient.import.importing', 'Importing…')
                : t('perient.import.importPasted', 'Import text')}
            </Button>
          ) : null}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function ImportChatsSummary({
  result,
  t
}: {
  result: ImportChatsResult
  t: Translate
}): React.JSX.Element {
  return (
    <div
      role="status"
      className="space-y-2 rounded-md border border-border bg-muted/20 p-3 text-xs"
    >
      <div className="flex flex-wrap items-center gap-1.5">
        {result.importedCount === 0 && result.errors.length > 0 ? (
          <AlertCircle className="size-3.5 shrink-0 text-destructive" />
        ) : (
          <CheckCircle2 className="size-3.5 shrink-0 text-status-success" />
        )}
        <span className="font-medium text-foreground">
          {result.importedCount === 1
            ? t('perient.import.importedOne', '1 chat imported')
            : t('perient.import.importedMany', '{{count}} chats imported', {
                count: result.importedCount
              })}
        </span>
        {result.duplicateCount > 0 ? (
          <Badge variant="compactMuted">
            {result.duplicateCount === 1
              ? t('perient.import.duplicateSkippedOne', '1 duplicate skipped')
              : t('perient.import.duplicatesSkipped', '{{count}} duplicates skipped', {
                  count: result.duplicateCount
                })}
          </Badge>
        ) : null}
        {result.skippedCount > 0 ? (
          <Badge variant="warning">
            {t('perient.import.skippedCount', '{{count}} skipped', {
              count: result.skippedCount
            })}
          </Badge>
        ) : null}
      </div>
      {result.truncatedCount > 0 ? (
        <DialogWarning>
          {t(
            'perient.import.truncatedNotice',
            'Stopped after reaching the 5,000-conversation import limit.'
          )}
        </DialogWarning>
      ) : null}
      {result.errors.length > 0 ? (
        <ul className="scrollbar-sleek max-h-24 space-y-1 overflow-y-auto text-destructive">
          {result.errors.map((message, index) => (
            <li key={`${index}-${message}`} className="break-words">
              {message}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  )
}
