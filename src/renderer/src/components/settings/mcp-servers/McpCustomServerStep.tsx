// Custom server: the tool editor bots use, in Settings' words. One field takes a URL, a start command
// or a pasted config; a paste that names several servers lists them to add together. Local CLI
// entries from the catalog or MCP Registry require explicit confirmation before saving.
import React, { useId, useState } from 'react'
import { AlertTriangle, ExternalLink } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { DialogTitle } from '@/components/ui/dialog'
import { Label } from '@/components/ui/label'
import { useTranslate } from '@/i18n/use-translate'
import { BotToolEditor } from '@/components/bots/BotToolEditor'
import type { RuntimeClientTarget } from '../../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import type { BotToolInput, BotToolServer } from '../../../../../shared/bot-tools'
import type { McpServerTrustTier } from '../../../../../shared/mcp-servers/mcp-registry-types'
import { isSafeHttpsUrl } from '../../../../../shared/mcp-servers/mcp-server-catalog'
import type { McpServerWorkspaces } from '../../../../../shared/mcp-servers/mcp-servers'
import { parseMcpServersPaste } from '../../../../../shared/bot-tool-paste'
import { addMcpServer, type McpServerView } from '@/runtime/mcp-servers/mcp-servers-client'
import { useMcpHostPlatform } from './mcp-server-agents'
import { useMountedRef } from '@/hooks/useMountedRef'

const NO_PREFIXES: Readonly<Record<string, string>> = {}

export type McpCommandConfirmation = {
  name: string
  /** Reverse-DNS namespace when sourced from the Official MCP Registry. */
  registryName?: string
  /** Primary remote hostname when a registry entry also advertises a remote endpoint. */
  remoteHost?: string
  command: string
  args: readonly string[]
  envKeys?: readonly string[]
  packageSource?: {
    registryType: 'npm' | 'pypi'
    identifier: string
    version: string
  }
  verified?: McpServerTrustTier
  docsUrl?: string
}

function CommandConfirmationBanner({
  info,
  confirmed,
  onConfirmedChange
}: {
  info: McpCommandConfirmation
  confirmed: boolean
  onConfirmedChange: (checked: boolean) => void
}): React.JSX.Element {
  const t = useTranslate()
  const checkboxId = useId()
  const packageLabel = info.packageSource
    ? `${info.packageSource.registryType}: ${info.packageSource.identifier}@${info.packageSource.version}`
    : null
  const safeDocsUrl = isSafeHttpsUrl(info.docsUrl) ? info.docsUrl : undefined
  const docsLink = safeDocsUrl ? (
    <Button
      type="button"
      variant="link-muted"
      size="inline"
      onClick={() => void Promise.resolve(window.api?.shell?.openUrl(safeDocsUrl)).catch(() => {})}
    >
      {t('perient.mcp.confirmCommand.docs', 'View source')}
      <ExternalLink className="size-3" />
    </Button>
  ) : null
  return (
    <div
      role="alert"
      className="space-y-3 rounded-lg border border-status-warning-border bg-status-warning-background p-3.5 text-sm text-status-warning-text"
    >
      <div className="flex items-start gap-2.5">
        <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <p className="font-medium">
              {t('perient.mcp.confirmCommand.title', 'Review local command before installing')}
            </p>
            {info.verified === 'official' ? (
              <Badge variant="success">{t('perient.mcp.badge.official', 'Official')}</Badge>
            ) : info.verified === 'community' ? (
              <Badge variant="warning">{t('perient.mcp.badge.community', 'Community')}</Badge>
            ) : null}
          </div>
          <p className="text-xs">
            {t(
              'perient.mcp.confirmCommand.body',
              '{{name}} runs a local executable on this host (no shell). Only install packages you trust.',
              { name: info.name }
            )}
          </p>
        </div>
      </div>
      <div className="space-y-1.5 rounded-md border border-border bg-background p-2.5 text-xs text-foreground">
        {packageLabel ? (
          <div className="flex flex-wrap items-center justify-between gap-2 text-muted-foreground">
            <span className="font-mono [overflow-wrap:anywhere]">{packageLabel}</span>
            {docsLink}
          </div>
        ) : docsLink ? (
          <div className="flex justify-end">{docsLink}</div>
        ) : null}
        {info.registryName ? (
          <div>
            <span className="font-medium text-muted-foreground">
              {t('perient.mcp.confirmCommand.registryName', 'Registry ID:')}
            </span>{' '}
            <code className="font-mono [overflow-wrap:anywhere]">{info.registryName}</code>
          </div>
        ) : null}
        {info.remoteHost ? (
          <div>
            <span className="font-medium text-muted-foreground">
              {t('perient.mcp.confirmCommand.remoteHost', 'Remote host:')}
            </span>{' '}
            <code className="font-mono [overflow-wrap:anywhere]">{info.remoteHost}</code>
          </div>
        ) : null}
        <div>
          <span className="font-medium text-muted-foreground">
            {t('perient.mcp.confirmCommand.executable', 'Executable:')}
          </span>{' '}
          <code className="font-mono [overflow-wrap:anywhere]">{info.command}</code>
        </div>
        {info.args.length > 0 ? (
          <div>
            <span className="font-medium text-muted-foreground">
              {t('perient.mcp.confirmCommand.arguments', 'Arguments:')}
            </span>{' '}
            <code className="font-mono [overflow-wrap:anywhere]">{info.args.join(' ')}</code>
          </div>
        ) : null}
        {info.envKeys && info.envKeys.length > 0 ? (
          <div>
            <span className="font-medium text-muted-foreground">
              {t('perient.mcp.confirmCommand.envKeys', 'Required environment variables:')}
            </span>{' '}
            <code className="font-mono [overflow-wrap:anywhere]">{info.envKeys.join(', ')}</code>
          </div>
        ) : null}
      </div>
      <div className="flex items-start gap-2">
        <Checkbox
          id={checkboxId}
          checked={confirmed}
          className="mt-0.5"
          onCheckedChange={(checked) => onConfirmedChange(checked === true)}
        />
        <Label htmlFor={checkboxId}>
          {t(
            'perient.mcp.confirmCommand.checkbox',
            'I trust this package and want to run this local command on my host.'
          )}
        </Label>
      </div>
    </div>
  )
}

export function McpCustomServerStep({
  target,
  servers,
  initial,
  onAdded,
  workspaces,
  headerPrefixes = NO_PREFIXES,
  commandConfirmation,
  fromRegistry = false,
  onCancel
}: {
  target: RuntimeClientTarget
  servers: readonly McpServerView[]
  initial?: BotToolServer
  /** Header values a catalog app puts before the token (GitHub's `Bearer `), added when it's left out. */
  headerPrefixes?: Readonly<Record<string, string>>
  /** When set, requires explicit user confirmation before revealing and submitting the local CLI form. */
  commandConfirmation?: McpCommandConfirmation
  /** Marks remote saves as originating from the Official MCP Registry so the host checks DNS. */
  fromRegistry?: boolean
  /** Where each added server is on from the start; all workspaces without it. */
  workspaces?: McpServerWorkspaces
  /** The servers added: one, or every one a paste named; only while the dialog shows. */
  onAdded: (servers: McpServerView[]) => void
  onCancel: () => void
}): React.JSX.Element {
  const t = useTranslate()
  const platform = useMcpHostPlatform(target)
  const mounted = useMountedRef()
  const [confirmed, setConfirmed] = useState(false)
  const done = (addedServers: McpServerView[]): void => {
    if (mounted.current) {
      onAdded(addedServers)
    }
  }
  const withPrefixes = (config: BotToolInput): BotToolInput =>
    'url' in config
      ? {
          ...config,
          headers: config.headers.map((row) => {
            const prefix = headerPrefixes[row.key]
            // Only the catalog app's own address, and only a bare token: a value that already
            // names a scheme ("bearer …", "token …") stays as typed.
            if (
              prefix &&
              initial &&
              'url' in initial &&
              config.url === initial.url &&
              'value' in row &&
              row.value !== undefined
            ) {
              const trimmed = row.value.trim()
              return /^\S+$/.test(trimmed)
                ? { ...row, value: `${prefix}${trimmed}` }
                : { ...row, value: trimmed }
            }
            return row
          })
        }
      : config
  const add = async (config: BotToolInput): Promise<McpServerView> => {
    if (commandConfirmation && !confirmed) {
      throw new Error(
        t(
          'perient.mcp.confirmCommand.required',
          'Confirm that you trust this local command before adding the server.'
        )
      )
    }
    return addMcpServer(target, {
      config: withPrefixes(config),
      ...(workspaces ? { workspaces } : {}),
      ...(fromRegistry ? { fromRegistry: true } : {})
    })
  }
  return (
    <div className="scrollbar-sleek min-h-0 space-y-4 overflow-y-auto p-6">
      <DialogTitle>
        {commandConfirmation
          ? t('perient.mcp.confirmCommand.heading', 'Add {{name}}', {
              name: commandConfirmation.name
            })
          : t('settings.mcpServers.custom.title', 'Custom server')}
      </DialogTitle>
      {commandConfirmation ? (
        <CommandConfirmationBanner
          info={commandConfirmation}
          confirmed={confirmed}
          onConfirmedChange={setConfirmed}
        />
      ) : null}
      {commandConfirmation && !confirmed ? (
        <div className="flex justify-end gap-2 border-t border-border pt-3">
          <Button type="button" variant="ghost" size="sm" onClick={onCancel}>
            {t('settings.bots.tools.details.cancel', 'Cancel')}
          </Button>
          <Button type="button" size="sm" disabled>
            {t('perient.mcp.confirmCommand.continue', 'Confirm above to continue')}
          </Button>
        </div>
      ) : (
        <BotToolEditor
          context={{ platform }}
          host={null}
          initial={initial}
          taken={new Set(servers.map((server) => server.name))}
          words={{
            sourceLabel: t(
              'settings.mcpServers.custom.sourceLabel',
              'Server URL, start command or config'
            ),
            sourceHint: t(
              'settings.mcpServers.custom.sourceHint',
              'Paste a server URL, start command or config, or enter the details yourself.'
            ),
            nameTaken: (name) =>
              t(
                'settings.mcpServers.custom.nameTaken',
                'A server named {{name}} already exists. Choose another name.',
                { name }
              )
          }}
          parsePaste={(text) => parseMcpServersPaste(text, platform, t)}
          onCancel={onCancel}
          onSave={async (config) => done([await add(config)])}
          onSaveMany={async (configs) => {
            const added: McpServerView[] = []
            // One at a time: each add rewrites the host's one list.
            for (const config of configs) {
              added.push(await add(config))
            }
            done(added)
          }}
        />
      )}
    </div>
  )
}
