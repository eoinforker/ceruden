import { defineFixture } from '../../../../component-fixtures/component-fixture'
import { UnfinishedWorkPanel } from './UnfinishedWorkPanel'
import type { HostedUnfinishedItem } from './UnfinishedWorkList'

const NOW = 1_800_000_000_000
const ago = (minutes: number): number => NOW - minutes * 60_000
const item = (
  key: string,
  workspaceName: string,
  minutes: number,
  reasons: HostedUnfinishedItem['reasons'],
  chat?: string
): HostedUnfinishedItem => ({
  key,
  fingerprint: key,
  workspaceId: key,
  workspaceName,
  at: ago(minutes),
  reasons,
  environmentId: null,
  ...(chat === undefined ? {} : { chat: { sessionId: key, name: chat } })
})

export const Open = defineFixture({
  width: 340,
  render: () => (
    <div className="flex h-[760px] flex-col justify-end">
      <UnfinishedWorkPanel
        open
        onToggle={() => undefined}
        onOpen={() => undefined}
        onDismiss={() => undefined}
        reading={{
          at: NOW,
          moreWorkspaces: true,
          items: [
            item('1', 'storefront', 12, [{ code: 'cut-off' }], 'Add gift cards to checkout'),
            item(
              '2',
              'billing-api',
              95,
              [{ code: 'question' }],
              'Move invoices to the new tax rules and backfill last year'
            ),
            item('3', 'search-ranking', 60 * 26, [
              { code: 'uncommitted', count: 3 },
              { code: 'unmerged', count: 2 }
            ]),
            item('4', 'docs-site', 60 * 24 * 5, [{ code: 'usage-limit' }], '')
          ]
        }}
      />
    </div>
  )
})
