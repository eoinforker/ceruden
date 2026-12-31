import type { JiraIssueFilter } from '../../../../src/shared/jira/jira-types'
import type { TaskProvider } from '../../../../src/shared/work-items/task-providers'
import type { PickerOption } from '../../components/sheets/PickerModal'
import type { Translate } from '../../i18n/mobile-i18n'
import { jiraFilterLabel } from '../providers/jira/mobile-jira-issue-filters'

export const PROVIDER_LABELS: Record<TaskProvider, string> = {
  github: 'GitHub',
  gitlab: 'GitLab',
  linear: 'Linear',
  jira: 'Jira'
}

export function providerEmptyLabel(t: Translate, provider: TaskProvider): string {
  switch (provider) {
    case 'github':
      return t('tasks.taskViewOptions.noGitHubTasks', 'No GitHub tasks')
    case 'gitlab':
      return t('tasks.taskViewOptions.noGitLabTasks', 'No GitLab tasks')
    case 'linear':
      return t('tasks.taskViewOptions.noLinearTasks', 'No Linear tasks')
    case 'jira':
      return t('tasks.taskViewOptions.noJiraTasks', 'No Jira tasks')
  }
}

/** What the empty list is for, and the first thing to try. */
export function providerEmptyMessage(t: Translate, provider: TaskProvider): string {
  switch (provider) {
    case 'github':
      return t(
        'tasks.taskViewOptions.noGitHubTasksDetail',
        'Issues and pull requests from your projects show up here. Tap + to write an issue, or change the filter.'
      )
    case 'gitlab':
      return t(
        'tasks.taskViewOptions.noGitLabTasksDetail',
        'Issues and merge requests from your projects show up here. Change the filter to see more.'
      )
    case 'linear':
      return t(
        'tasks.taskViewOptions.noLinearTasksDetail',
        'Your Linear issues show up here. Tap + to write one, or change the filter.'
      )
    case 'jira':
      return t(
        'tasks.taskViewOptions.noJiraTasksDetail',
        'Your Jira issues show up here. Change the filter to see more.'
      )
  }
}

export function jiraFilterOptions(t: Translate): PickerOption<JiraIssueFilter>[] {
  return [
    {
      value: 'assigned',
      label: jiraFilterLabel(t, 'assigned'),
      subtitle: t('tasks.taskViewOptions.assignedSubtitle', 'Unresolved issues assigned to you')
    },
    {
      value: 'reported',
      label: jiraFilterLabel(t, 'reported'),
      subtitle: t('tasks.taskViewOptions.reportedSubtitle', 'Unresolved issues you reported')
    },
    {
      value: 'all',
      label: jiraFilterLabel(t, 'all'),
      subtitle: t(
        'tasks.taskViewOptions.allSubtitle',
        'Unresolved issues across the selected sites'
      )
    },
    {
      value: 'done',
      label: jiraFilterLabel(t, 'done'),
      subtitle: t('tasks.taskViewOptions.doneSubtitle', 'Your recently resolved issues')
    }
  ]
}
