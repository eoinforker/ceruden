import { useEffect, useMemo, useState } from 'react'
import {
  ChevronDown,
  ChevronRight,
  GitBranch,
  Network,
  RotateCw,
  Send,
  Square,
  TerminalSquare
} from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import {
  buildSubagentTree,
  formatCompactTokens,
  isSubagentActiveStatus,
  summarizeSubagents,
  type CerudenSubagentNode,
  type CerudenSubagentStatus
} from './ceruden-hud-types'

export type CerudenAgentHubDrawerProps = {
  readonly agents: readonly CerudenSubagentNode[]
  readonly defaultOpen?: boolean
  readonly open?: boolean
  readonly onOpenChange?: (open: boolean) => void
  readonly onSteer?: (agentId: string, instruction: string) => void | Promise<void>
  readonly onRevive?: (agentId: string) => void | Promise<void>
  readonly onKill?: (agentId: string) => void | Promise<void>
  readonly className?: string
}

function statusBadgeVariant(
  status: CerudenSubagentStatus
): 'default' | 'success' | 'warning' | 'destructive' | 'compactMuted' {
  if (status === 'running') {
    return 'default'
  }
  if (status === 'completed') {
    return 'success'
  }
  if (status === 'waiting') {
    return 'warning'
  }
  if (status === 'failed' || status === 'killed') {
    return 'destructive'
  }
  return 'compactMuted'
}

const DEPTH_PAD_CLASSES = ['', 'pl-4', 'pl-8', 'pl-12', 'pl-16'] as const

export function CerudenAgentHubDrawer({
  agents,
  defaultOpen = false,
  open: controlledOpen,
  onOpenChange,
  onSteer,
  onRevive,
  onKill,
  className
}: CerudenAgentHubDrawerProps): React.JSX.Element {
  const t = useTranslate()
  const [uncontrolledOpen, setUncontrolledOpen] = useState(defaultOpen)
  const [steeringId, setSteeringId] = useState<string | null>(null)
  const [steerInput, setSteerInput] = useState('')
  const isOpen = controlledOpen ?? uncontrolledOpen

  const setOpen = (next: boolean): void => {
    if (controlledOpen === undefined) {
      setUncontrolledOpen(next)
    }
    onOpenChange?.(next)
  }

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent): void => {
      if (event.altKey && !event.ctrlKey && !event.metaKey && event.key.toLowerCase() === 'a') {
        event.preventDefault()
        const next = !isOpen
        if (controlledOpen === undefined) {
          setUncontrolledOpen(next)
        }
        onOpenChange?.(next)
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [controlledOpen, isOpen, onOpenChange])

  const rows = useMemo(() => buildSubagentTree(agents), [agents])
  const summary = useMemo(() => summarizeSubagents(agents), [agents])

  const submitSteer = (agentId: string): void => {
    const trimmed = steerInput.trim()
    if (!trimmed) {
      return
    }
    void onSteer?.(agentId, trimmed)
    setSteerInput('')
    setSteeringId(null)
  }

  return (
    <section
      data-ceruden-agent-hub=""
      aria-label={t('ceruden.hud.agentHub.label', 'Ceruden Agent Hub')}
      className={cn(
        'overflow-hidden rounded-xl border border-border bg-card text-card-foreground shadow-xs',
        className
      )}
    >
      <div className="flex items-center justify-between gap-2 bg-muted/40 px-3 py-2">
        <button
          type="button"
          onClick={() => setOpen(!isOpen)}
          aria-expanded={isOpen}
          className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 text-left focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        >
          {isOpen ? (
            <ChevronDown className="size-3.5 shrink-0 text-muted-foreground" />
          ) : (
            <ChevronRight className="size-3.5 shrink-0 text-muted-foreground" />
          )}
          <Network className="size-3.5 shrink-0 text-primary" />
          <span className="truncate text-xs font-semibold text-foreground">
            {t('ceruden.hud.agentHub.title', 'Agent Hub')}
          </span>
          <Badge variant={summary.active > 0 ? 'default' : 'compactMuted'}>
            {t('ceruden.hud.agentHub.activeCount', '{{active}}/{{total}} live', {
              active: summary.active,
              total: summary.total
            })}
          </Badge>
        </button>
        <div className="flex shrink-0 items-center gap-2 text-2xs text-muted-foreground">
          <span className="font-mono">
            {formatCompactTokens(summary.totalInputTokens)}/
            {formatCompactTokens(summary.totalOutputTokens)}
          </span>
          <kbd className="rounded border border-border bg-background px-1.5 py-0.5 font-mono text-3xs text-muted-foreground">
            Alt+A
          </kbd>
        </div>
      </div>

      {isOpen ? (
        <div className="divide-y divide-border border-t border-border">
          {rows.length === 0 ? (
            <p className="px-3 py-4 text-center text-xs text-muted-foreground">
              {t(
                'ceruden.hud.agentHub.empty',
                'No subagent worktrees active yet. Parallel omp, Antigravity, Claude, and Grok workers appear here.'
              )}
            </p>
          ) : (
            rows.map(({ node, depth }) => {
              const active = isSubagentActiveStatus(node.status)
              const isSteering = steeringId === node.id
              return (
                <div
                  key={node.id}
                  data-ceruden-subagent-row={node.id}
                  className={cn('space-y-1.5 px-3 py-2.5', DEPTH_PAD_CLASSES[depth] ?? '')}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                      <span className="truncate text-xs font-medium text-foreground">
                        {node.role}
                      </span>
                      <Badge variant="compactOutline">{node.runtime}</Badge>
                      <Badge variant="compactSubtle">{node.model}</Badge>
                      <Badge variant={statusBadgeVariant(node.status)}>{node.status}</Badge>
                      {node.worktreeBranch ? (
                        <span className="inline-flex items-center gap-1 rounded bg-muted px-1.5 py-0.5 font-mono text-3xs text-muted-foreground">
                          <GitBranch className="size-2.5" />
                          {node.worktreeBranch}
                        </span>
                      ) : null}
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      <span className="pr-1 font-mono text-2xs text-muted-foreground">
                        {formatCompactTokens(node.inputTokens ?? 0)} /{' '}
                        {formatCompactTokens(node.outputTokens ?? 0)}
                      </span>
                      {active ? (
                        <Button
                          type="button"
                          variant="outline"
                          size="xs-compact"
                          onClick={() => {
                            setSteeringId((curr) => (curr === node.id ? null : node.id))
                            setSteerInput('')
                          }}
                        >
                          <Send />
                          <span>{t('ceruden.hud.agentHub.steer', 'Steer')}</span>
                        </Button>
                      ) : (
                        <Button
                          type="button"
                          variant="outline"
                          size="xs-compact"
                          onClick={() => void onRevive?.(node.id)}
                        >
                          <RotateCw />
                          <span>{t('ceruden.hud.agentHub.revive', 'Revive')}</span>
                        </Button>
                      )}
                      {active ? (
                        <Button
                          type="button"
                          variant="ghost-destructive"
                          size="xs-compact"
                          onClick={() => void onKill?.(node.id)}
                        >
                          <Square />
                          <span>{t('ceruden.hud.agentHub.kill', 'Kill')}</span>
                        </Button>
                      ) : null}
                    </div>
                  </div>

                  {node.transcriptPreview ? (
                    <div className="flex items-start gap-1.5 rounded-md border border-border/70 bg-muted/30 px-2 py-1 text-2xs text-muted-foreground">
                      <TerminalSquare className="mt-0.5 size-3 shrink-0" />
                      <p className="line-clamp-2 min-w-0 font-mono">{node.transcriptPreview}</p>
                    </div>
                  ) : null}

                  {isSteering ? (
                    <div className="flex items-center gap-1.5 pt-1">
                      <Input
                        density="compact"
                        autoFocus
                        value={steerInput}
                        placeholder={t(
                          'ceruden.hud.agentHub.steerPlaceholder',
                          'Send course correction to worker…'
                        )}
                        onChange={(e) => setSteerInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                            submitSteer(node.id)
                          } else if (e.key === 'Escape') {
                            setSteeringId(null)
                          }
                        }}
                      />
                      <Button
                        type="button"
                        size="xs"
                        disabled={!steerInput.trim()}
                        onClick={() => submitSteer(node.id)}
                      >
                        {t('ceruden.common.send', 'Send')}
                      </Button>
                    </div>
                  ) : null}
                </div>
              )
            })
          )}
        </div>
      ) : null}
    </section>
  )
}
