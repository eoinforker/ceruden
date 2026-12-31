import { useEffect, useState } from 'react'
import { Check, ChevronRight } from 'lucide-react'
import { toast } from 'sonner'
import { BotAppBrandLogo } from '@/components/bots/apps/BotAppBrandLogo'
import { botToolErrorMessage } from '@/components/bots/bot-tools-client'
import { McpServerSignInDialog } from '@/components/settings/mcp-servers/McpServerSignInDialog'
import { McpServersAddDialog } from '@/components/settings/mcp-servers/McpServersAddDialog'
import { mcpServerNeedsSignIn } from '@/components/settings/mcp-servers/mcp-server-words'
import type { McpSignInServer } from '@/components/settings/mcp-servers/McpServerSignInDialog'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'
import { LoadingSpinner } from '@/components/ui/LoadingSpinner'
import { useTranslate } from '@/i18n/use-translate'
import { addMcpServer, type McpServerView } from '@/runtime/mcp-servers/mcp-servers-client'
import { appStoreActions } from '@/store/actions'
import { GitHubRow } from './IntegrationsStep'
import { THIS_COMPUTER, type OnboardingTool } from './use-onboarding-tools'

type Open = { kind: 'github' } | { kind: 'all' } | { kind: 'sign-in'; server: McpSignInServer }

function signInOf({ id, name, detail }: McpServerView): Open {
  return { kind: 'sign-in', server: { id, name, detail } }
}

/** The tools they already have, each signed in to for real; everything here is optional. */
export function OnboardingToolsStep({
  tools,
  servers,
  onDialogChange
}: {
  tools: readonly OnboardingTool[]
  servers: readonly McpServerView[]
  /** Setup steps back a layer while a sign-in is open over it. */
  onDialogChange: (open: boolean) => void
}): React.JSX.Element {
  const t = useTranslate()
  const [open, setOpen] = useState<Open | null>(null)
  const [adding, setAdding] = useState<string | null>(null)
  const show = (next: Open | null): void => {
    setOpen(next)
    onDialogChange(next !== null)
  }
  useEffect(() => () => onDialogChange(false), [onDialogChange])

  const connect = async (tool: OnboardingTool): Promise<void> => {
    if (tool.id === 'github') {
      show({ kind: 'github' })
      return
    }
    if (tool.server) {
      show(signInOf(tool.server))
      return
    }
    if (!tool.url) {
      return
    }
    setAdding(tool.id)
    try {
      const server = await addMcpServer(THIS_COMPUTER, { source: tool.url, name: tool.id })
      if (mcpServerNeedsSignIn(server)) {
        show(signInOf(server))
      }
    } catch (error) {
      toast.error(botToolErrorMessage(error))
    }
    setAdding(null)
  }

  return (
    <div className="space-y-4">
      <ul className="grid grid-cols-3 gap-2.5">
        {tools.map((tool) => {
          const connected = tool.state === 'connected'
          return (
            <li key={tool.id}>
              <button
                type="button"
                disabled={connected || adding !== null}
                onClick={() => void connect(tool)}
                className="relative flex h-30 w-full flex-col items-center justify-center gap-1.5 rounded-xl border border-border bg-card px-2 text-center transition-colors outline-none hover:bg-accent/60 focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none"
              >
                {connected ? (
                  <Check className="absolute top-2.5 right-2.5 size-4 text-foreground" />
                ) : adding === tool.id ? (
                  <LoadingSpinner className="absolute top-2.5 right-2.5 size-4" />
                ) : null}
                <BotAppBrandLogo app={tool} size="catalog" />
                <span className="text-sm font-medium">{tool.name}</span>
                <span className="text-xs text-muted-foreground">{toolNote(tool, t)}</span>
              </button>
            </li>
          )
        })}
      </ul>
      <Button size="sm" variant="ghost" onClick={() => show({ kind: 'all' })}>
        {t('components.onboarding.tools.all', 'See all tools')}
        <ChevronRight />
      </Button>
      <McpServersAddDialog
        title={t('components.onboarding.tools.addTitle', 'Connect a tool')}
        target={THIS_COMPUTER}
        servers={servers}
        open={open?.kind === 'all'}
        onOpenChange={(next) => show(next ? { kind: 'all' } : null)}
        onSignIn={(server) => show({ kind: 'sign-in', server })}
        onManage={() => show(null)}
      />
      <McpServerSignInDialog
        target={THIS_COMPUTER}
        hostName={t('components.onboarding.tools.thisComputer', 'this computer')}
        server={open?.kind === 'sign-in' ? open.server : null}
        onClose={() => show(null)}
      />
      <Dialog
        open={open?.kind === 'github'}
        onOpenChange={(next) => {
          if (!next) {
            show(null)
            void appStoreActions.refreshPreflightStatus({ force: true })
          }
        }}
      >
        <DialogContent aria-describedby={undefined}>
          <DialogTitle>{t('components.onboarding.tools.github', 'Connect GitHub')}</DialogTitle>
          <GitHubRow compact />
        </DialogContent>
      </Dialog>
    </div>
  )
}

function toolNote(tool: OnboardingTool, t: ReturnType<typeof useTranslate>): string {
  if (tool.state === 'connected') {
    return t('components.onboarding.tools.connected', 'Connected')
  }
  if (tool.state === 'needs-sign-in') {
    return t('components.onboarding.tools.finish', 'Finish sign-in')
  }
  return tool.used
    ? t('components.onboarding.tools.used', 'In your project')
    : t('components.onboarding.tools.connect', 'Connect')
}
