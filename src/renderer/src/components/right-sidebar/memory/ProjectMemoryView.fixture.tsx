import { useState } from 'react'
import { defineFixture } from '../../../component-fixtures/component-fixture'
import type { ProjectMemoryRecord } from '../../../../../shared/project-memory/project-memory'
import { EMPTY_MEMORY_DRAFT, type ProjectMemoryDraft } from './ProjectMemoryComposer'
import { ProjectMemoryView } from './ProjectMemoryView'

const NOW = Date.now()
const ago = (minutes: number): number => NOW - minutes * 60_000

const RECORDS: ProjectMemoryRecord[] = [
  {
    id: '00000001',
    kind: 'claim',
    text: 'Renaming the error codes',
    files: ['src/api/errors.ts', 'src/api/http/response-with-a-long-name.ts'],
    by: { kind: 'agent', name: 'Tidy the error codes', workspace: 'error-codes' },
    at: ago(12),
    endsAt: ago(-48)
  },
  {
    id: '00000002',
    kind: 'decision',
    topic: 'api-errors',
    text: 'Every error has a stable code, and the message can change.',
    files: ['src/api'],
    by: { kind: 'person', name: '' },
    at: ago(95)
  },
  {
    id: '00000003',
    kind: 'decision',
    topic: 'dates',
    text: 'Store UTC. Show the reader their own time zone.',
    files: [],
    by: { kind: 'agent', name: 'Fix the calendar', workspace: 'calendar' },
    at: ago(60 * 26),
    elsewhere: true
  },
  {
    id: '00000004',
    kind: 'note',
    text: 'The staging database resets every night at 02:00.',
    files: [],
    by: { kind: 'agent', name: '', workspace: 'seed-data' },
    at: ago(60 * 24 * 3)
  }
]

function Panel({
  records,
  start = EMPTY_MEMORY_DRAFT
}: {
  records: ProjectMemoryRecord[]
  start?: ProjectMemoryDraft
}): React.JSX.Element {
  const [draft, setDraft] = useState(start)
  const nothing = (): void => undefined
  return (
    <div className="flex h-[560px] w-[320px] flex-col bg-background text-foreground">
      <ProjectMemoryView
        found={{ project: 'storefront', records, shared: records.length > 0 }}
        now={NOW}
        draft={draft}
        saving={false}
        onDraft={setDraft}
        onSave={nothing}
        onEdit={(record) =>
          setDraft({ topic: record.topic ?? '', text: record.text, replaces: record.id })
        }
        onRemove={nothing}
        onEnd={nothing}
      />
    </div>
  )
}

export const Full = defineFixture({
  width: 344,
  render: () => <Panel records={RECORDS} />
})

export const Empty = defineFixture({
  width: 344,
  render: () => <Panel records={[]} />
})

export const Writing = defineFixture({
  width: 344,
  render: () => (
    <Panel
      records={RECORDS.slice(1)}
      start={{ topic: 'Tests', text: 'Prove a change by running it.' }}
    />
  )
})
