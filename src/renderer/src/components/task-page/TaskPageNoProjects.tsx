import { List } from 'lucide-react'
import { RailPageEmpty } from '@/components/rail-page/RailPageEmpty'
import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'
import { useAppStore } from '@/store'

/** `canPick`: the header's project picker lists projects, none of them picked. */
export function TaskPageNoProjects({ canPick }: { canPick: boolean }): React.JSX.Element {
  const t = useTranslate()
  return (
    <RailPageEmpty
      icon={List}
      title={
        canPick
          ? t('taskPage.empty.noneSelectedTitle', 'No project selected')
          : t('taskPage.empty.noProjectsTitle', 'No projects to show tasks from')
      }
      description={
        canPick
          ? t(
              'taskPage.empty.noneSelectedBody',
              'Pick a project above to see its pull requests and issues.'
            )
          : t(
              'taskPage.empty.noRemoteBody',
              'Add a project hosted on GitHub or GitLab to see its pull requests and issues here.'
            )
      }
    >
      {canPick ? null : (
        <Button size="sm" onClick={() => useAppStore.getState().openModal('add-repo')}>
          {t('taskPage.empty.addProject', 'Add project')}
        </Button>
      )}
    </RailPageEmpty>
  )
}
