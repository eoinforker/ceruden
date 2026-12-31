import type React from 'react'
import { DndContext } from '@dnd-kit/core'
import { Columns2 } from 'lucide-react'
import TabBar from '../../tab-bar/TabBar'
import { noop, type VariantId } from './workbench-workspaces'

export function ParallelWorkersPane({ variant }: { variant: VariantId }): React.JSX.Element {
  const isLight = variant === 'daylight' || variant === 'baseline-light' || variant === 'split'
  const workers: {
    tab: string
    agent: 'codex' | 'gemini'
    elapsed: string
    summary: string
    files: string
  }[] = [
    {
      tab: 'tax-rules',
      agent: 'codex',
      elapsed: 'Worked for 38s ›',
      summary:
        'Moved EU promo discount application after regional VAT in pricing/vat.ts. All 11 tax unit tests pass.',
      files: 'src/pricing/vat.ts · +14 −6'
    },
    {
      tab: 'promo-tests',
      agent: 'gemini',
      elapsed: 'Worked for 51s ›',
      summary:
        'Added 8 regression tests for EU10 and EU20 across DE, FR, and NL checkout snapshots. Sent verdict to coordinator.',
      files: 'tests/checkout/eu-promo.spec.ts · +92 −0'
    }
  ]

  return (
    <div className="flex min-w-0 flex-1 flex-col bg-background">
      {workers.map((worker, index) => (
        <div
          key={worker.tab}
          className={`flex min-h-0 flex-1 flex-col${index > 0 ? ' border-t border-strip-border' : ''}`}
        >
          <div className="@container/tab-strip flex h-(--workspace-tab-row-height) shrink-0 items-center justify-between border-b border-strip-border bg-tab-bar pr-2">
            <div className="min-w-0 flex-1">
              <DndContext>
                <TabBar
                  tabs={[
                    {
                      id: `w-${worker.tab}`,
                      worktreeId: 'wt-checkout',
                      ptyId: null,
                      title: worker.tab,
                      customTitle: null,
                      color: null,
                      sortOrder: 0,
                      createdAt: 0,
                      launchAgent: worker.agent
                    }
                  ]}
                  activeTabId={`w-${worker.tab}`}
                  activeTabType="terminal"
                  worktreeId="wt-checkout"
                  groupId={`group-${worker.tab}`}
                  expandedPaneByTabId={{}}
                  showAgentLaunchItems={false}
                  onActivate={noop}
                  onClose={noop}
                  onCloseOthers={noop}
                  onCloseToRight={noop}
                  onCloseToLeft={noop}
                  onNewTerminalTab={noop}
                  onNewBrowserTab={noop}
                  onSetCustomTitle={noop}
                  onSetTabColor={noop}
                  onTogglePaneExpand={noop}
                />
              </DndContext>
            </div>
            {index === 0 ? <Columns2 className="size-3.5 shrink-0 text-muted-foreground" /> : null}
          </div>
          <div className="flex flex-1 flex-col gap-3 p-4 text-xs text-foreground">
            <div className="rounded-lg border border-border bg-card px-3 py-2 text-2xs">
              <div className="flex items-center justify-between">
                <span className="font-medium">Task from coordinator · Fix ACME-412</span>
                <span className="text-muted-foreground">done</span>
              </div>
            </div>
            <div className="text-2xs text-muted-foreground">{worker.elapsed}</div>
            <p className="m-0 max-w-[260px] leading-relaxed text-foreground/90">{worker.summary}</p>
            <div
              className="mt-auto inline-flex w-fit items-center gap-2 rounded-md border border-border px-2.5 py-1 font-mono text-3xs"
              style={{
                backgroundColor: isLight ? 'rgb(38 32 20 / 0.03)' : 'rgb(255 255 255 / 0.03)'
              }}
            >
              <span className="text-muted-foreground">{worker.files}</span>
            </div>
          </div>
        </div>
      ))}
    </div>
  )
}
