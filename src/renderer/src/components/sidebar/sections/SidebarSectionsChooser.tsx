import React from 'react'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import { useTranslate } from '@/i18n/use-translate'
import { selectBotsEnabled } from '@/lib/bots-enabled'
import { useAppStoreFields, useAppStoreKey } from '@/store/use-app-store-keys'
import { appStoreActions } from '@/store/actions'
import {
  SIDEBAR_SECTION_IDS,
  normalizeHiddenSidebarSections,
  withSidebarSection,
  type SidebarSectionId
} from '../../../../../shared/sidebar-list/sections/sidebar-section-choice'
import { WorktreeCardsIntroPanel } from '../workspace-card/template/WorktreeCardsIntroPanel'

const HEADING_ID = 'sidebar-sections-chooser-heading'

function useSectionCopy(): Record<SidebarSectionId, { title: string; detail: string }> {
  const t = useTranslate()
  return {
    threads: {
      title: t('sidebar.sections.threads', 'Threads'),
      detail: t('sidebar.sections.threadsDetail', 'Conversations, waiting on you first')
    },
    projects: {
      title: t('dashboard.sidebar.projects', 'Projects'),
      detail: t('sidebar.sections.projectsDetail', 'Your work, grouped by project')
    },
    bots: {
      title: t('sidebar.sections.bots', 'Bots'),
      detail: t('sidebar.sections.botsDetail', 'Helpers that keep running for you')
    }
  }
}

/** Switches apply as they flip, so the sidebar beside the card is the preview. */
export function SidebarSectionsChooser(): React.JSX.Element {
  const t = useTranslate()
  const copy = useSectionCopy()
  const saved = useAppStoreKey('settings', (settings) => settings?.sidebarHiddenSections)
  const hidden = React.useMemo(() => normalizeHiddenSidebarSections(saved), [saved])
  const botsEnabled = useAppStoreFields(['settings', 'cerudenProfileAuthStatus'], selectBotsEnabled)
  const [before] = React.useState(hidden)
  const close = (): void => appStoreActions.setSidebarSectionsChooserOpen(false)
  const goBack = (): void => {
    void appStoreActions.updateSettings({ sidebarHiddenSections: before })
    close()
  }
  const keep = (): void => {
    void appStoreActions.updateSettings({ sidebarSectionsIntroSeen: true })
    close()
  }
  const lastList = hidden.includes('threads')
    ? 'projects'
    : hidden.includes('projects')
      ? 'threads'
      : null
  return (
    <WorktreeCardsIntroPanel besideList labelledBy={HEADING_ID} onEscape={goBack}>
      <p id={HEADING_ID} className="text-[13px] font-semibold leading-snug">
        {t('sidebar.sections.chooserTitle', 'What belongs in your sidebar?')}
      </p>
      <ul className="mt-2 flex flex-col">
        {SIDEBAR_SECTION_IDS.filter((id) => id !== 'bots' || botsEnabled).map((id) => {
          const switchId = `sidebar-section-${id}`
          return (
            <li key={id} className="flex items-center justify-between gap-3 py-1.5">
              <label htmlFor={switchId} className="min-w-0 flex-1">
                <span className="block font-medium">{copy[id].title}</span>
                <span className="block text-xs text-muted-foreground">{copy[id].detail}</span>
              </label>
              <Switch
                id={switchId}
                checked={!hidden.includes(id)}
                disabled={id === lastList}
                onCheckedChange={(shown) => {
                  void appStoreActions.updateSettings({
                    sidebarHiddenSections: withSidebarSection(hidden, id, shown)
                  })
                }}
              />
            </li>
          )
        })}
      </ul>
      <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
        {lastList
          ? t('sidebar.sections.oneStays', 'Threads or Projects always stays on.')
          : t('sidebar.sections.hiddenKeeps', 'Turning a list off only hides it. Nothing stops.')}
      </p>
      <div className="mt-3 flex justify-end gap-2">
        <Button type="button" variant="ghost" size="sm" onClick={goBack}>
          {t('sidebar.sections.undo', 'Undo')}
        </Button>
        <Button type="button" size="sm" onClick={keep}>
          {t('sidebar.sections.done', 'Looks good')}
        </Button>
      </div>
    </WorktreeCardsIntroPanel>
  )
}
