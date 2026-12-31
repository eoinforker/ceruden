import React from 'react'
import {
  ChevronRight,
  ClipboardCheck,
  GitPullRequest,
  ListChecks,
  Plus,
  Rocket,
  type LucideIcon
} from 'lucide-react'
import { useTranslate } from '@/i18n/use-translate'
import { getAutomationTemplates, type AutomationTemplate } from './automation-templates'
import { preloadAutomationsEditorDialog } from '../LazyAutomationsPageEditorDialog'

const TEMPLATE_ICONS: Record<string, LucideIcon> = {
  'repo-health-weekday': ClipboardCheck,
  'release-prep-weekly': Rocket,
  'recurring-review-daily': GitPullRequest,
  'maintenance-hourly': ListChecks
}

function StartRow({
  icon: Icon,
  label,
  description,
  onSelect
}: {
  icon: LucideIcon
  label: string
  description: string
  onSelect: () => void
}): React.JSX.Element {
  return (
    <button
      type="button"
      onPointerEnter={preloadAutomationsEditorDialog}
      onFocus={preloadAutomationsEditorDialog}
      onClick={onSelect}
      className="group flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-accent focus-visible:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
    >
      <Icon className="size-4 shrink-0 text-muted-foreground group-hover:text-foreground" />
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-medium">{label}</span>
        <span className="mt-0.5 line-clamp-2 block text-xs text-muted-foreground">
          {description}
        </span>
      </span>
      <ChevronRight className="size-4 shrink-0 text-muted-foreground group-hover:text-foreground" />
    </button>
  )
}

/** First visit: what automations are for, then the templates and a blank start as one list. */
export function AutomationTemplateEmptyState({
  title,
  onOpenCreate
}: {
  title: string
  onOpenCreate: (template?: AutomationTemplate) => void
}): React.JSX.Element {
  const t = useTranslate()
  return (
    <div className="mx-auto w-full max-w-2xl px-(--rail-page-gutter) py-12">
      <h2 className="text-sm font-semibold">{title}</h2>
      <p className="mt-1 text-xs leading-5 text-muted-foreground">
        {t(
          'automations.templates.intro',
          'An automation starts an agent on a schedule you set. Pick a template and change anything before you save it.'
        )}
      </p>
      <div className="mt-4 divide-y divide-border overflow-hidden rounded-lg border border-border">
        {getAutomationTemplates().map((template) => (
          <StartRow
            key={template.id}
            icon={TEMPLATE_ICONS[template.id] ?? ListChecks}
            label={template.label}
            description={template.description}
            onSelect={() => onOpenCreate(template)}
          />
        ))}
        <StartRow
          icon={Plus}
          label={t('automations.templates.startFromScratch', 'Start from scratch')}
          description={t(
            'automations.templates.startFromScratchDetail',
            'Write your own instructions and choose when they run.'
          )}
          onSelect={() => onOpenCreate()}
        />
      </div>
    </div>
  )
}
