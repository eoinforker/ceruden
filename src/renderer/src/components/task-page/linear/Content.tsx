import { RailPageEmpty } from '@/components/rail-page/RailPageEmpty'
import type { TaskPageComposerActionsModel } from '../use-task-page-composer-actions'
import LinearIssueWorkspace from '@/components/task-page/linear/issue-workspace/LinearIssueWorkspace'
import { LoaderCircle } from 'lucide-react'
import { LinearIcon } from '@/components/task-page/task-page-localized-options'
import { useTranslate } from '@/i18n/use-translate'
import { Button } from '@/components/ui/button'
import { TaskPageLinearProjectOverview } from './projects/ProjectOverview'
import { TaskPageLinearProjectList } from './projects/ProjectList'
import { TaskPageLinearCustomViewList } from './views/CustomViewList'
import { TaskPageLinearCustomViewProjects } from './views/CustomViewProjects'
import { TaskPageLinearIssueList } from './issues/IssueList'
export function TaskPageLinearContent({
  model
}: {
  model: TaskPageComposerActionsModel
}): React.JSX.Element | null {
  const t = useTranslate()
  const {
    linearStatusReady,
    linearConnected,
    taskSource,
    selectedLinearIssue,
    linearDetailSourceContext,
    openRelatedLinearIssue,
    closeTaskDetailPage,
    linearMode,
    selectedLinearProject,
    linearProjectTab,
    selectedLinearCustomView,
    activeLinearIssueContextLabel,
    setLinearConnectOpen,
    handleUseLinearItem
  } = model
  return taskSource === 'linear' && selectedLinearIssue ? (
    <LinearIssueWorkspace
      issue={selectedLinearIssue}
      variant="page"
      backLabel={
        activeLinearIssueContextLabel ?? t('taskProviders.linear.listLabel', 'Linear list')
      }
      onUse={handleUseLinearItem}
      onOpenIssue={openRelatedLinearIssue}
      onClose={closeTaskDetailPage}
      sourceContext={linearDetailSourceContext}
    />
  ) : !linearStatusReady ? (
    <div className="mt-4 flex items-center justify-center py-14">
      <LoaderCircle className="size-5 animate-spin text-muted-foreground" />
    </div>
  ) : !linearConnected ? (
    <RailPageEmpty
      icon={LinearIcon}
      title={t('auto.components.TaskPage.6d56559467', 'Connect your Linear account')}
      description={t(
        'taskPage.empty.linearBody',
        'Browse your Linear issues here and start work on one.'
      )}
    >
      <Button size="sm" onClick={() => setLinearConnectOpen(true)}>
        {t('auto.components.TaskPage.851017590d', 'Add Linear access')}
      </Button>
    </RailPageEmpty>
  ) : selectedLinearProject && linearProjectTab === 'overview' ? (
    <TaskPageLinearProjectOverview model={model} />
  ) : linearMode === 'projects' && !selectedLinearProject ? (
    <TaskPageLinearProjectList model={model} />
  ) : linearMode === 'views' && !selectedLinearCustomView ? (
    <TaskPageLinearCustomViewList model={model} />
  ) : selectedLinearCustomView?.model === 'project' && !selectedLinearProject ? (
    <TaskPageLinearCustomViewProjects model={model} />
  ) : (
    <TaskPageLinearIssueList model={model} />
  )
}
