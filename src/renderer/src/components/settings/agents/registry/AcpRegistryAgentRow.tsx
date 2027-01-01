import { Suspense, useId, useState } from 'react'
import {
  Bot,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  Download,
  ExternalLink,
  Loader2,
  Terminal,
  Trash2
} from 'lucide-react'
import { toast } from 'sonner'
import { lazyWithRetry } from '@/app-shell/startup/lazy-with-retry'
import { AgentIcon } from '@/components/agent/icons/AgentIcon'
import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'
import { openAppHttpLinkFromAnchor } from '@/lib/browser/navigation/app-http-link-open'
import type {
  AcpRegistryCatalogItem,
  AcpRegistryDistributionKind
} from '../../../../../../shared/acp/acp-registry-types'
import { SettingsBadge } from '../../form-controls/SettingsFormControls'

const OnboardingInlineCommandTerminal = lazyWithRetry(
  () =>
    import('../../../onboarding/OnboardingInlineCommandTerminal').then((module) => ({
      default: module.OnboardingInlineCommandTerminal
    })),
  { reloadKey: 'acp-registry-inline-setup-terminal' }
)

type AcpRegistryAgentRowProps = {
  item: AcpRegistryCatalogItem
  expanded: boolean
  installing: boolean
  removing: boolean
  onToggleExpanded: () => void
  onInstall: (id: string, distributionKind?: AcpRegistryDistributionKind) => Promise<void>
  onRemove: (id: string) => Promise<void>
  onRefreshAfterTerminal: () => void
}

export function AcpRegistryAgentRow({
  item,
  expanded,
  installing,
  removing,
  onToggleExpanded,
  onInstall,
  onRemove,
  onRefreshAfterTerminal
}: AcpRegistryAgentRowProps): React.JSX.Element {
  const t = useTranslate()
  const panelId = useId()
  const { entry } = item
  const defaultKind =
    item.installedRecord?.distributionKind ?? item.recommendedLaunch?.distributionKind
  const [selectedKind, setSelectedKind] = useState<AcpRegistryDistributionKind | undefined>(
    defaultKind
  )
  const [copiedCommand, setCopiedCommand] = useState(false)
  const [terminalOpen, setTerminalOpen] = useState(false)
  const [iconFailed, setIconFailed] = useState(false)

  const activeKind =
    selectedKind && item.launchesByDistribution[selectedKind] ? selectedKind : defaultKind
  const activeLaunch =
    (activeKind ? item.launchesByDistribution[activeKind] : undefined) ?? item.recommendedLaunch
  const isInstalled = item.installed || item.detectedInCeruden
  const displayCommand =
    item.installedRecord?.displayCommand ?? activeLaunch?.displayCommand ?? entry.id
  const envEntries = Object.entries(item.installedRecord?.env ?? activeLaunch?.env ?? {})
  const docsUrl = entry.repository ?? entry.website
  const canInstall = Boolean(activeLaunch?.supportedOnHost) && !installing && !removing

  const copyCommand = (): void => {
    void window.api?.ui
      ?.writeClipboardText(displayCommand)
      .then(() => {
        setCopiedCommand(true)
        setTimeout(() => setCopiedCommand(false), 1800)
      })
      .catch(() => {
        toast.error(t('settings.agents.acpRegistry.copyFailed', 'Could not copy launch command.'))
      })
  }

  return (
    <div data-acp-registry-agent={entry.id} className="py-3">
      <div
        className="flex cursor-pointer flex-wrap items-center gap-3 rounded-md px-2 py-1 transition-colors hover:bg-accent"
        onClick={(event) => {
          const target = event.target
          if (
            target instanceof Element &&
            event.currentTarget.contains(target) &&
            !target.closest('button, a, input, [data-acp-command]')
          ) {
            onToggleExpanded()
          }
        }}
      >
        <div className="flex size-7 shrink-0 items-center justify-center rounded-md border border-border/50 bg-background/50">
          {item.cerudenAgentId ? (
            <AgentIcon agent={item.cerudenAgentId} size={16} />
          ) : entry.icon && !iconFailed ? (
            <img
              src={entry.icon}
              alt=""
              width={16}
              height={16}
              loading="lazy"
              onError={() => setIconFailed(true)}
              className="size-4 object-contain dark:invert"
            />
          ) : (
            <Bot aria-hidden className="size-4 text-muted-foreground" />
          )}
        </div>

        <div className="min-w-36 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={onToggleExpanded}
              aria-expanded={expanded}
              aria-controls={panelId}
              className="inline-flex items-center gap-1 rounded-sm text-sm leading-none font-medium text-foreground outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
            >
              {expanded ? (
                <ChevronDown aria-hidden className="size-3 text-muted-foreground" />
              ) : (
                <ChevronRight aria-hidden className="size-3 text-muted-foreground" />
              )}
              <span>{entry.name}</span>
            </button>
            <span className="font-mono text-2xs text-muted-foreground">v{entry.version}</span>
            {item.distributions.map((kind) => (
              <SettingsBadge key={kind} tone="muted">
                {kind}
              </SettingsBadge>
            ))}
          </div>
          <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">{entry.description}</p>
        </div>

        <div className="ml-auto flex shrink-0 items-center gap-2">
          {isInstalled ? (
            <SettingsBadge tone="accent">
              <Check aria-hidden className="size-3" />
              {t('settings.agents.acpRegistry.installed', 'Installed')}
            </SettingsBadge>
          ) : (
            <Button
              type="button"
              variant="outline"
              size="xs"
              disabled={!canInstall}
              title={
                activeLaunch && !activeLaunch.supportedOnHost
                  ? activeLaunch.unsupportedReason
                  : undefined
              }
              onClick={() => void onInstall(entry.id, activeKind)}
            >
              {installing ? (
                <>
                  <Loader2 aria-hidden className="size-3 animate-spin motion-reduce:animate-none" />
                  {t('settings.agents.acpRegistry.adding', 'Adding...')}
                </>
              ) : (
                <>
                  <Download aria-hidden className="size-3" />
                  {t('settings.agents.acpRegistry.addToCeruden', 'Add to Ceruden')}
                </>
              )}
            </Button>
          )}
        </div>
      </div>

      {expanded ? (
        <div
          id={panelId}
          className="mt-2.5 ml-9 space-y-3 rounded-lg border border-border/70 bg-muted/25 p-3 text-xs"
        >
          {item.distributions.length > 1 ? (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-2xs font-medium text-muted-foreground">
                {t('settings.agents.acpRegistry.distribution', 'Distribution')}
              </span>
              <div className="flex flex-wrap items-center gap-1">
                {item.distributions.map((kind) => {
                  const selected = kind === activeKind
                  const launch = item.launchesByDistribution[kind]
                  return (
                    <Button
                      key={kind}
                      type="button"
                      size="xs"
                      variant={selected ? 'secondary' : 'ghost'}
                      disabled={!launch?.supportedOnHost}
                      onClick={() => setSelectedKind(kind)}
                    >
                      <span className="font-mono">{kind}</span>
                    </Button>
                  )
                })}
              </div>
            </div>
          ) : null}

          <div className="space-y-1">
            <div className="flex items-center justify-between gap-2">
              <span className="text-2xs font-medium text-muted-foreground">
                {t('settings.agents.acpRegistry.launchCommand', 'Launch command')}
              </span>
              <div className="flex items-center gap-1">
                <Button type="button" variant="ghost-muted" size="xs" onClick={copyCommand}>
                  {copiedCommand ? (
                    <>
                      <Check aria-hidden className="size-3" />
                      {t('settings.agents.acpRegistry.copied', 'Copied')}
                    </>
                  ) : (
                    <>
                      <Copy aria-hidden className="size-3" />
                      {t('settings.agents.acpRegistry.copy', 'Copy')}
                    </>
                  )}
                </Button>
                {activeLaunch?.supportedOnHost ? (
                  <Button
                    type="button"
                    variant={terminalOpen ? 'secondary' : 'ghost-muted'}
                    size="xs"
                    onClick={() => setTerminalOpen((open) => !open)}
                  >
                    <Terminal aria-hidden className="size-3" />
                    {terminalOpen
                      ? t('settings.agents.acpRegistry.hideTerminal', 'Hide terminal')
                      : t('settings.agents.acpRegistry.setupTerminal', 'Setup terminal')}
                  </Button>
                ) : null}
              </div>
            </div>
            <div
              data-acp-command=""
              className="overflow-x-auto rounded-md border border-border/60 bg-background/80 px-2.5 py-1.5 font-mono text-2xs text-foreground select-all"
            >
              {displayCommand}
            </div>
            {activeLaunch && !activeLaunch.supportedOnHost && activeLaunch.unsupportedReason ? (
              <p className="text-2xs text-muted-foreground">{activeLaunch.unsupportedReason}</p>
            ) : null}
          </div>

          {envEntries.length > 0 ? (
            <div className="space-y-1">
              <span className="text-2xs font-medium text-muted-foreground">
                {t('settings.agents.acpRegistry.environment', 'Environment')}
              </span>
              <div className="flex flex-wrap gap-1.5">
                {envEntries.map(([key, value]) => (
                  <code
                    key={key}
                    className="rounded border border-border/50 bg-background/60 px-1.5 py-0.5 font-mono text-3xs text-muted-foreground"
                  >
                    {key}={value || '""'}
                  </code>
                ))}
              </div>
            </div>
          ) : null}

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/50 pt-2 text-2xs text-muted-foreground">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span className="font-mono">{entry.id}</span>
              {entry.license ? <span>{entry.license}</span> : null}
              {entry.authors && entry.authors.length > 0 ? (
                <span>{entry.authors.join(', ')}</span>
              ) : null}
              {item.detectedInCeruden && !item.installed ? (
                <span>
                  {t('settings.agents.acpRegistry.detectedLocally', 'Detected on this machine')}
                </span>
              ) : null}
            </div>
            <div className="flex items-center gap-2">
              {docsUrl ? (
                <a
                  href={docsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={openAppHttpLinkFromAnchor}
                  className="inline-flex items-center gap-1 text-2xs text-muted-foreground transition-colors hover:text-foreground"
                >
                  {t('settings.agents.acpRegistry.docs', 'Docs')}
                  <ExternalLink aria-hidden className="size-3" />
                </a>
              ) : null}
              {item.installed ? (
                <Button
                  type="button"
                  variant="ghost-muted-destructive"
                  size="xs"
                  disabled={removing}
                  onClick={() => void onRemove(entry.id)}
                >
                  {removing ? (
                    <Loader2
                      aria-hidden
                      className="size-3 animate-spin motion-reduce:animate-none"
                    />
                  ) : (
                    <Trash2 aria-hidden className="size-3" />
                  )}
                  {t('settings.agents.acpRegistry.remove', 'Remove')}
                </Button>
              ) : null}
            </div>
          </div>

          {terminalOpen && activeLaunch?.supportedOnHost ? (
            <div className="pt-1">
              <Suspense
                fallback={
                  <p className="text-xs text-muted-foreground">
                    {t('settings.agents.loadingInstaller', 'Starting installer terminal...')}
                  </p>
                }
              >
                <OnboardingInlineCommandTerminal
                  command={displayCommand}
                  title={t('settings.agents.acpRegistry.runTitle', 'Run {{agent}}', {
                    agent: entry.name
                  })}
                  ariaLabel={t(
                    'settings.agents.acpRegistry.runTerminalLabel',
                    'Run {{agent}} setup terminal',
                    { agent: entry.name }
                  )}
                  description={t(
                    'settings.agents.acpRegistry.runDescription',
                    'Press Enter to run or authenticate {{agent}} directly in this terminal.',
                    { agent: entry.name }
                  )}
                  autoScrollIntoView={false}
                  terminalTopMarginPx={4}
                  terminalHeightPx={200}
                  worktreeId={`acp-registry-setup-${entry.id}`}
                  onCommandFinished={onRefreshAfterTerminal}
                />
              </Suspense>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}
