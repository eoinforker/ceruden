import React, { useEffect } from 'react'
import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'
import { isPairedWebClientWindow } from '@/app-shell/chrome/desktop-window-chrome'
import {
  selectOnboardingSettled,
  selectOtherOneTimeTipShown,
  selectProactiveSurfaceBusy
} from '@/store/onboarding/onboarding-settled-gate'
import { useAppStoreFields, useAppStoreKey } from '@/store/use-app-store-keys'
import { appStoreActions } from '@/store/actions'
import { selectFolderWorkspaces } from '@/store/workspaces/catalog/workspace-record-fields'
import { selectActivityInboxEnabled } from '@/lib/activity-center-enabled'
import { WorktreeCardsIntroPanel } from '../workspace-card/template/WorktreeCardsIntroPanel'
import { SidebarSectionsChooser } from './SidebarSectionsChooser'

const HEADING_ID = 'sidebar-sections-welcome-heading'

/** Offered once, when there is a list to arrange and nothing else is asking for attention. */
function useSidebarSectionsWelcomeDue(): boolean {
  const unanswered = useAppStoreFields(
    ['settings', 'appRailIntroStage'],
    (s) =>
      s.settings !== null &&
      s.settings.sidebarSectionsIntroSeen !== true &&
      s.appRailIntroStage === null &&
      !selectActivityInboxEnabled(s)
  )
  const settled = useAppStoreFields(
    ['persistedUIReady', 'onboardingSettled'],
    selectOnboardingSettled
  )
  const hasProjects = useAppStoreFields(
    ['repos', 'folderWorkspaces'],
    (s) => s.repos.length > 0 || selectFolderWorkspaces(s).length > 0
  )
  const busy = useAppStoreFields(
    ['activeContextualTourId', 'activeModal', 'contextualToursOnboardingVisible'],
    selectProactiveSurfaceBusy
  )
  // The card style note shares this edge.
  const cardNoteOpen = useAppStoreFields(
    ['worktreeCardsIntroChoice', 'worktreeCardsMinimalDisplayIntroOpen'],
    (s) => s.worktreeCardsIntroChoice !== null || s.worktreeCardsMinimalDisplayIntroOpen
  )
  const otherTipShown = useAppStoreFields(
    ['oneTimeTipThisSession', 'contextualToursStartedThisSession'],
    (s) => selectOtherOneTimeTipShown(s, 'sidebar-sections')
  )
  const sidebarOpen = useAppStoreKey('sidebarOpen')
  const workspacesShown = useAppStoreKey('activeView', (view) => view === 'terminal')
  return (
    unanswered &&
    settled &&
    hasProjects &&
    sidebarOpen &&
    workspacesShown &&
    !busy &&
    !cardNoteOpen &&
    !otherTipShown &&
    !isPairedWebClientWindow()
  )
}

export function SidebarSectionsCard(): React.JSX.Element | null {
  const t = useTranslate()
  const chooserOpen = useAppStoreKey('sidebarSectionsChooserOpen')
  const welcomeDue = useSidebarSectionsWelcomeDue()
  useEffect(() => {
    if (welcomeDue) {
      appStoreActions.claimOneTimeTip('sidebar-sections')
    }
  }, [welcomeDue])
  if (chooserOpen) {
    return <SidebarSectionsChooser />
  }
  if (!welcomeDue) {
    return null
  }
  const dismiss = (): void => {
    void appStoreActions.updateSettings({ sidebarSectionsIntroSeen: true })
  }
  return (
    <WorktreeCardsIntroPanel besideList inList labelledBy={HEADING_ID} onEscape={dismiss}>
      <p id={HEADING_ID} className="text-[13px] font-semibold leading-snug">
        {t('sidebar.sections.welcomeTitle', 'Meet Threads')}
      </p>
      <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
        {t(
          'sidebar.sections.welcomeBody',
          'Every conversation in one list, with the ones waiting on you first. Keep it, or show only the lists you use.'
        )}
      </p>
      <div className="mt-3 flex flex-wrap justify-end gap-2">
        <Button type="button" variant="ghost" size="sm" onClick={dismiss}>
          {t('sidebar.sections.notNow', 'Not now')}
        </Button>
        <Button
          type="button"
          size="sm"
          onClick={() => appStoreActions.setSidebarSectionsChooserOpen(true)}
        >
          {t('sidebar.sections.arrange', 'Choose lists')}
        </Button>
      </div>
    </WorktreeCardsIntroPanel>
  )
}
