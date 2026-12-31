import { useState } from 'react'
import { defineFixture } from '../../component-fixtures/component-fixture'
import type { Bot } from '../../../../shared/bot-types'
import { PortalContainerContext } from '../ui/portal-container-context'
import { BotGoalDialog } from './BotGoalDialog'

const bot: Bot = {
  id: 'bot-watch',
  name: 'Night watch',
  hostId: 'local',
  folder: 'night-watch',
  folderWorkspaceId: 'fw-watch',
  agent: 'claude',
  avatar: null,
  paused: false,
  notifications: { needsPermission: true, taskComplete: true, couldNotFinish: true },
  members: [],
  slack: null,
  linear: null,
  github: null,
  chatSessionId: null,
  createdAt: 1,
  updatedAt: 1
}

function Shot({ agent }: { agent: Bot['agent'] }): React.JSX.Element {
  const [container, setContainer] = useState<HTMLDivElement | null>(null)
  return (
    <div ref={setContainer} className="relative h-[520px] transform-gpu">
      {container ? (
        <PortalContainerContext value={container}>
          <BotGoalDialog bot={{ ...bot, agent }} open onOpenChange={() => {}} />
        </PortalContainerContext>
      ) : null}
    </div>
  )
}

export const Claude = defineFixture({ width: 560, render: () => <Shot agent="claude" /> })
export const NoKnownPrices = defineFixture({ width: 560, render: () => <Shot agent="cursor" /> })
