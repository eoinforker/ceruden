// A host with no servers anywhere: Add a server, or, on another host, copy this computer's list.
// Copying adds each URL and command again on that host; saved values and sign-ins stay behind.
import { SettingsEmptyState } from '../section-layout/SettingsEmptyState'
import React, { useEffect, useState } from 'react'
import { RefreshCw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'
import { translateLocalExecutionHostLabel } from '@/runtime/hosts/display/execution-host-label'
import type { RuntimeClientTarget } from '../../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import { readMcpServerList } from '@/runtime/mcp-servers/mcp-servers-client'

const LOCAL: RuntimeClientTarget = { kind: 'local' }

export function McpEmptyHost({
  target,
  hostName,
  copying,
  refreshing,
  onAdd,
  onRefresh,
  onCopyFromLocal
}: {
  target: RuntimeClientTarget
  hostName: string
  copying: boolean
  refreshing: boolean
  onAdd: () => void
  onRefresh: () => void
  onCopyFromLocal: (localIds: readonly string[], localName: string) => void
}): React.JSX.Element {
  const t = useTranslate()
  const localName = translateLocalExecutionHostLabel(undefined, t)
  // Ids of this computer's own servers, when it has any and Settings shows another host.
  const [localIds, setLocalIds] = useState<string[]>([])
  const remote = target.kind === 'environment'
  useEffect(() => {
    if (!remote) {
      return
    }
    let live = true
    void readMcpServerList(LOCAL).then(
      (list) => {
        if (live) {
          setLocalIds(list.servers.filter((server) => !server.plugin).map((server) => server.id))
        }
      },
      // This computer without MCP servers on offers nothing to copy.
      () => undefined
    )
    return () => {
      live = false
    }
  }, [remote])

  const canCopy = remote && localIds.length > 0

  return (
    <SettingsEmptyState
      action={
        <>
          <Button
            variant="ghost"
            size="icon-sm"
            disabled={copying || refreshing}
            aria-label={t('settings.mcpServers.refresh', 'Refresh')}
            onClick={onRefresh}
          >
            <RefreshCw className={refreshing ? 'size-3.5 animate-spin' : 'size-3.5'} />
          </Button>
          <Button variant="outline" size="sm" disabled={copying} onClick={onAdd}>
            {t('settings.mcpServers.addServer', 'Add a server')}
          </Button>
          {canCopy ? (
            <Button
              size="sm"
              disabled={copying}
              onClick={() => onCopyFromLocal(localIds, localName)}
            >
              {copying
                ? t('settings.mcpServers.empty.copying', 'Copying…')
                : t('settings.mcpServers.empty.copyFrom', 'Copy from {{host}}', {
                    host: localName
                  })}
            </Button>
          ) : null}
        </>
      }
      note={
        canCopy
          ? t(
              'settings.mcpServers.empty.copyNote',
              'Copies addresses and commands from {{host}}. Saved keys and sign-ins aren’t copied.',
              { host: localName }
            )
          : undefined
      }
    >
      {t(
        'settings.mcpServers.empty.title',
        'No MCP servers on {{host}} yet. Add one to give agents extra tools.',
        { host: hostName }
      )}
    </SettingsEmptyState>
  )
}
