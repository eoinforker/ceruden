import { useCallback, useEffect, useState } from 'react'
import { ExternalLink, Loader2, RefreshCw, Terminal } from 'lucide-react'
import { toast } from 'sonner'
import { ManagedRuntimeInstallRow } from '@/components/managed-runtime/ManagedRuntimeInstallRow'
import { Button } from '@/components/ui/button'
import { getRendererAppPlatform } from '@/app-shell/platform/renderer-app-platform'
import { useTranslate, type Translate } from '@/i18n/use-translate'
import { getAgentCatalog } from '@/lib/agent-catalog/agent-catalog'
import { openAppHttpLinkFromAnchor } from '@/lib/browser/navigation/app-http-link-open'
import { CERUDEN_TERMINAL_COMMAND_FINISHED_EVENT } from '@/lib/terminal/output/terminal-command-finished-event'
import { useManagedRuntimeInstall } from '@/runtime/hosts/installation/use-managed-runtime-install'
import { structuredAgentSessionTargetForHost } from '@/runtime/native-chat/session-ownership/structured-agent-session-owner'
import { useAppStore } from '@/store/index'
import { useRuntimeHostStatusSelector } from '@/store/slices/runtime-status/views/use-runtime-status-view'
import { agentSessionInstallCommand } from '../../../../shared/agent-session/lifecycle/launch/agent-session-setup-commands'
import type { AgentPickerEntry } from '../../../../shared/agent-launch/picker/agent-launch-picker'
import { parseExecutionHostId } from '../../../../shared/execution-host/execution-host'
import type { RuntimeClientTarget } from '../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import { lastVerifiedRuntimeStatus } from '../../../../shared/remote-runtime/host-status/runtime-host-status'
import { relayedWslHostPlatform } from '../../../../shared/remote-runtime/relay/relayed-wsl-host-id'
import {
  launchAgentInstallTerminal,
  readTerminalCommandFinishedWorktreeId
} from './launch-agent-install-terminal'

const LOCAL_TARGET: RuntimeClientTarget = { kind: 'local' }

async function recheckInstalledAgents(
  environmentId: string | null,
  t: Translate,
  setRechecking: (value: boolean) => void
): Promise<void> {
  setRechecking(true)
  try {
    const store = useAppStore.getState()
    await (environmentId
      ? store.refreshRuntimeDetectedAgents(environmentId, null, { userInitiated: true })
      : store.refreshDetectedAgents(store.activeWorktreeId, {
          wakeWslDistro: true,
          userInitiated: true
        }))
  } catch {
    toast.error(
      t(
        'components.native-chat.install.cliRecheckFailed',
        'Could not check installed agents on this host. Try again.'
      )
    )
  } finally {
    setRechecking(false)
  }
}

async function runInstallInTerminal(
  hostTarget: RuntimeClientTarget,
  installCommand: string,
  t: Translate,
  setOpeningTerminal: (value: boolean) => void,
  setLaunchedWorktreeId: (value: string) => void
): Promise<void> {
  setOpeningTerminal(true)
  try {
    const launchedId = await launchAgentInstallTerminal({ hostTarget, installCommand, t })
    if (launchedId) {
      setLaunchedWorktreeId(launchedId)
    }
  } finally {
    setOpeningTerminal(false)
  }
}

/** An agent the host lacks: offers 1-click managed install or in-app terminal install with auto-recheck. */
export function AgentLaunchInstallPrompt({ entry }: { entry: AgentPickerEntry }) {
  const t = useTranslate()
  const homepageUrl = getAgentCatalog().find((agent) => agent.id === entry.agent)?.homepageUrl
  const executionHostId = entry.rows[0]?.executionHostId
  const resolvedTarget = executionHostId
    ? structuredAgentSessionTargetForHost(executionHostId)
    : LOCAL_TARGET
  const hostTarget = resolvedTarget ?? LOCAL_TARGET
  const environmentId = hostTarget.kind === 'environment' ? hostTarget.environmentId : null
  const local = (parseExecutionHostId(executionHostId)?.kind ?? 'local') === 'local'
  const hostPlatform = useRuntimeHostStatusSelector(environmentId, (statusEntry) =>
    environmentId
      ? (lastVerifiedRuntimeStatus(statusEntry)?.hostPlatform ??
        relayedWslHostPlatform(environmentId))
      : getRendererAppPlatform()
  )
  const managed = useManagedRuntimeInstall(hostTarget, entry.agent, resolvedTarget !== null)
  const installCommand = agentSessionInstallCommand(entry.agent, hostPlatform)
  const [openingTerminal, setOpeningTerminal] = useState(false)
  const [launchedWorktreeId, setLaunchedWorktreeId] = useState<string | null>(null)
  const [rechecking, setRechecking] = useState(false)

  const recheck = useCallback(
    (): Promise<void> => recheckInstalledAgents(environmentId, t, setRechecking),
    [environmentId, t]
  )

  useEffect(() => {
    if (!launchedWorktreeId) {
      return
    }
    const onFinished = (event: Event): void => {
      if (readTerminalCommandFinishedWorktreeId(event) === launchedWorktreeId) {
        void recheck()
      }
    }
    window.addEventListener(CERUDEN_TERMINAL_COMMAND_FINISHED_EVENT, onFinished)
    return () => window.removeEventListener(CERUDEN_TERMINAL_COMMAND_FINISHED_EVENT, onFinished)
  }, [launchedWorktreeId, recheck])

  const handleInstallInTerminal = async (): Promise<void> => {
    if (!installCommand || openingTerminal) {
      return
    }
    await runInstallInTerminal(
      hostTarget,
      installCommand,
      t,
      setOpeningTerminal,
      setLaunchedWorktreeId
    )
  }

  return (
    <div className="grid gap-2.5 px-2.5 py-3 text-xs text-muted-foreground">
      <span>
        {local
          ? t('agentPicker.agentNotInstalled', "{{agent}} isn't installed on this machine.", {
              agent: entry.label
            })
          : t('agentPicker.agentNotInstalledOnHost', "{{agent}} isn't installed on this host.", {
              agent: entry.label
            })}
      </span>
      {managed.kind === 'active' ? (
        <ManagedRuntimeInstallRow observation={managed} agentLabel={entry.label} menu={false}>
          {(line, actions) => (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0 flex-1">{line}</div>
              {actions ? <div className="flex shrink-0 items-center gap-1.5">{actions}</div> : null}
            </div>
          )}
        </ManagedRuntimeInstallRow>
      ) : installCommand ? (
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            size="xs"
            disabled={openingTerminal}
            onClick={() => void handleInstallInTerminal()}
          >
            {openingTerminal ? (
              <Loader2 className="size-3 animate-spin" />
            ) : (
              <Terminal className="size-3" />
            )}
            {t('agentPicker.installInTerminal', 'Install in terminal')}
          </Button>
          {launchedWorktreeId ? (
            <Button
              type="button"
              variant="outline"
              size="xs"
              disabled={rechecking}
              onClick={() => void recheck()}
            >
              {rechecking ? (
                <Loader2 className="size-3 animate-spin" />
              ) : (
                <RefreshCw className="size-3" />
              )}
              {t('components.native-chat.install.cliRecheck', 'Check again')}
            </Button>
          ) : null}
        </div>
      ) : null}
      {homepageUrl ? (
        <div className="flex items-center">
          <a
            href={homepageUrl}
            target="_blank"
            rel="noopener noreferrer"
            onClick={openAppHttpLinkFromAnchor}
            className="inline-flex items-center gap-1 text-2xs text-muted-foreground hover:text-foreground hover:underline"
          >
            {t('auto.components.settings.AgentsPane.fe4d630c94', 'Docs')}
            <ExternalLink className="size-2.5" />
          </a>
        </div>
      ) : null}
    </div>
  )
}
