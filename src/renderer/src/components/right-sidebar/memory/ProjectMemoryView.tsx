import { useTranslate } from '@/i18n/use-translate'
import type { ProjectMemoryRecord } from '../../../../../shared/project-memory/project-memory'
import type { ProjectMemoryFound } from '../../../../../shared/project-memory/project-memory-results'
import { ProjectMemoryComposer, type ProjectMemoryDraft } from './ProjectMemoryComposer'
import { ProjectMemoryRow } from './ProjectMemoryRow'

type Act = (record: ProjectMemoryRecord) => void

function Section({
  title,
  records,
  children
}: {
  title: string
  records: readonly ProjectMemoryRecord[]
  children: (record: ProjectMemoryRecord) => React.ReactNode
}): React.JSX.Element | null {
  return records.length === 0 ? null : (
    <section className="px-1 pt-3">
      <h3 className="px-2 pb-1 text-xs font-medium text-muted-foreground">{title}</h3>
      <ul>{records.map(children)}</ul>
    </section>
  )
}

export function ProjectMemoryView({
  found,
  now,
  draft,
  saving,
  onDraft,
  onSave,
  onEdit,
  onRemove,
  onEnd
}: {
  found: ProjectMemoryFound
  now: number
  draft: ProjectMemoryDraft
  saving: boolean
  onDraft: (draft: ProjectMemoryDraft) => void
  onSave: () => void
  onEdit: Act
  onRemove: Act
  onEnd: Act
}): React.JSX.Element {
  const t = useTranslate()
  const of = (kind: ProjectMemoryRecord['kind']): ProjectMemoryRecord[] =>
    found.records.filter((record) => record.kind === kind)
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <ProjectMemoryComposer draft={draft} saving={saving} onChange={onDraft} onSave={onSave} />
      <div className="scrollbar-sleek min-h-0 flex-1 overflow-y-auto pb-3">
        {found.records.length === 0 ? (
          <p className="px-3 pt-3 text-xs leading-relaxed text-muted-foreground">
            {t(
              'projectMemory.empty',
              'Save what was decided and every agent on {{project}} starts by knowing it. Agents add to it too, and say here which files they are editing.',
              { project: found.project }
            )}
          </p>
        ) : null}
        <Section title={t('projectMemory.editing', 'Being edited now')} records={of('claim')}>
          {(record) => <ProjectMemoryRow key={record.id} record={record} now={now} onEnd={onEnd} />}
        </Section>
        <Section title={t('projectMemory.decided', 'Decided')} records={of('decision')}>
          {(record) => (
            <ProjectMemoryRow
              key={record.id}
              record={record}
              now={now}
              onEdit={onEdit}
              onRemove={onRemove}
            />
          )}
        </Section>
        <Section title={t('projectMemory.notes', 'Good to know')} records={of('note')}>
          {(record) => (
            <ProjectMemoryRow key={record.id} record={record} now={now} onRemove={onRemove} />
          )}
        </Section>
      </div>
      {found.shared ? (
        <p className="border-t border-border/50 px-3 py-2 text-[11px] text-muted-foreground">
          {t('projectMemory.shared', 'Shared with your paired computers that have this project.')}
        </p>
      ) : null}
    </div>
  )
}
