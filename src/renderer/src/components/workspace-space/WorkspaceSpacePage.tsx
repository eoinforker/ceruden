import { WorkspaceSpaceManagerPanel } from '../status-bar/workspace-storage/WorkspaceSpaceManagerPanel'
import { RailPage } from '../rail-page/RailPage'
import { RailPageHeader } from '../rail-page/RailPageHeader'
import { useTranslate } from '@/i18n/use-translate'
import { appStoreActions } from '@/store/actions'

export default function WorkspaceSpacePage(): React.JSX.Element {
  const t = useTranslate()
  const isSeparateWindow = window.location.pathname.endsWith('/space.html')

  return (
    <RailPage>
      {!isSeparateWindow ? (
        <RailPageHeader
          title={t('auto.components.status.bar.WorkspaceSpaceCompactPanel.8ff597593d', 'Space')}
          close={{
            label: t('workspaceSpace.page.close', 'Close Space'),
            onClose: appStoreActions.closeSpacePage,
            escapeCloses: false,
            keepWithRail: true
          }}
        />
      ) : null}
      <div className="mx-auto flex min-h-0 w-full max-w-[96rem] flex-1 flex-col px-(--rail-page-gutter) py-3">
        <WorkspaceSpaceManagerPanel />
      </div>
    </RailPage>
  )
}
