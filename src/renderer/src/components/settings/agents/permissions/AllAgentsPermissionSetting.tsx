import { useTranslate } from '../../../../i18n/use-translate'
import type { AgentPermissionChoice } from '../../../../../../shared/agent-launch/permissions/tui-agent-permission-choice'
import { ChevronDown } from 'lucide-react'
import { Button } from '../../../ui/button'
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuRadioGroup
} from '../../../ui/dropdown-menu'
import {
  AgentPermissionChoiceItems,
  AgentPermissionChoiceName
} from '../../../agent/launch-settings/AgentPermissionChoiceItems'

export function AllAgentsPermissionSetting({
  chatOwnSupported = false,
  choice,
  withoutAutoChoice,
  onChange,
  onChangeWithoutAuto
}: {
  chatOwnSupported?: boolean
  choice: AgentPermissionChoice | null
  /** What the agents without Approve for me share; null when they differ. */
  withoutAutoChoice: AgentPermissionChoice | null
  onChange: (choice: AgentPermissionChoice) => void
  onChangeWithoutAuto: (choice: AgentPermissionChoice) => void
}): React.JSX.Element {
  const t = useTranslate()
  const title = t('settings.agents.permissionsTitle', 'Permissions')
  const ownLabel = t('settings.agents.permissionEachOwn', "Each agent's own settings")
  const withoutAutoTitle = t(
    'settings.agents.otherAgentsPermissionsLabel',
    'Permissions for other agents'
  )
  return (
    <section className="space-y-1">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div className="min-w-0 grow basis-52 space-y-1">
          <h3 className="text-sm font-medium">{title}</h3>
          <p className="text-xs text-muted-foreground">
            {t(
              'settings.agents.permissionsChoiceExplanation',
              'Set what agents can do without asking. Override individual agents below.'
            )}
          </p>
        </div>
        <DropdownMenu>
          <DropdownMenuTrigger asChild disabled={choice === null}>
            <Button
              type="button"
              variant="outline"
              size="select"
              aria-label={title}
              className="w-52 max-w-full justify-between"
            >
              {choice === null ? (
                <span className="h-4" />
              ) : (
                <AgentPermissionChoiceName choice={choice} ownLabel={ownLabel} truncate />
              )}
              <ChevronDown className="size-4 shrink-0 opacity-50" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent
            align="end"
            collisionPadding={8}
            className="w-72 max-w-(--radix-dropdown-menu-content-available-width)"
          >
            <DropdownMenuRadioGroup aria-label={title} value={choice ?? ''}>
              <AgentPermissionChoiceItems
                choices={['ask', 'auto', 'full-access', 'own']}
                ownLabel={ownLabel}
                chatOwnSupported={chatOwnSupported}
                onSelect={onChange}
              />
            </DropdownMenuRadioGroup>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      {choice === 'auto' ? (
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 pt-2">
          <span className="text-xs text-muted-foreground">
            {t('settings.agents.permissionWithoutAuto', 'Agents without Approve for me')}
          </span>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                type="button"
                variant="outline"
                size="select"
                aria-label={withoutAutoTitle}
                className="w-52 max-w-full justify-between"
              >
                {withoutAutoChoice === null ? (
                  <span className="truncate">{t('settings.agents.permissionMixed', 'Mixed')}</span>
                ) : (
                  <AgentPermissionChoiceName
                    choice={withoutAutoChoice}
                    ownLabel={ownLabel}
                    truncate
                  />
                )}
                <ChevronDown className="size-4 shrink-0 opacity-50" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent
              align="end"
              collisionPadding={8}
              className="w-72 max-w-(--radix-dropdown-menu-content-available-width)"
            >
              <DropdownMenuRadioGroup aria-label={withoutAutoTitle} value={withoutAutoChoice ?? ''}>
                <AgentPermissionChoiceItems
                  choices={['full-access', 'own']}
                  ownLabel={ownLabel}
                  chatOwnSupported={chatOwnSupported}
                  onSelect={onChangeWithoutAuto}
                />
              </DropdownMenuRadioGroup>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      ) : null}
    </section>
  )
}
