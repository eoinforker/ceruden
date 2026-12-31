import { useState } from 'react'
import { useTranslate } from '@/i18n/use-translate'
import type { Repo } from '../../../../shared/repository/repo-types'
import { defineFixture } from '../../component-fixtures/component-fixture'
import type { FoundProject } from './found-projects'
import { onboardingTasks, type OnboardingHelper } from './onboarding-first-tasks'
import { onboardingStepCopy } from './onboarding-step-copy'
import { OnboardingFooter } from './OnboardingFooter'
import { OnboardingHelperStep } from './OnboardingHelperStep'
import { OnboardingProjectStep } from './OnboardingProjectStep'
import { OnboardingStepper } from './OnboardingStepper'
import { OnboardingTaskStep } from './OnboardingTaskStep'
import { STEPS } from './use-onboarding-flow-types'

const noop = (): void => {}
const SHOP: Repo = {
  id: 'shop',
  path: '/Users/sam/code/shop-app',
  displayName: 'shop-app',
  badgeColor: '#6366f1',
  addedAt: 0
}

function Step({ index, children }: { index: number; children: React.ReactNode }) {
  const t = useTranslate()
  const copy = onboardingStepCopy(t, STEPS[index].id, true)
  return (
    <div className="flex flex-col gap-8 bg-background p-8 text-foreground">
      <OnboardingStepper stepIndex={index} disabled={false} onJump={noop} />
      <h1 className="text-3xl font-semibold tracking-tight">{copy.title}</h1>
      {children}
      <OnboardingFooter
        busy={false}
        primary={index === 0 ? null : { label: 'Continue', disabled: false, onClick: noop }}
        onBack={index === 0 ? null : noop}
        onSetUpLater={noop}
      />
    </div>
  )
}

function Helper({ agents }: { agents: readonly ('claude' | 'codex')[] }) {
  const [helper, setHelper] = useState<OnboardingHelper>('design-review')
  return (
    <Step index={1}>
      <OnboardingHelperStep
        helper={helper}
        botsEnabled
        asksFirst
        choice={{
          agent: agents[0] ?? null,
          agents,
          checking: false,
          setAgent: noop,
          checkAgain: noop
        }}
        onHelperChange={setHelper}
      />
    </Step>
  )
}

function Task() {
  const suggestions = onboardingTasks('chat', true, 'Fix checkout rounding')
  const [task, setTask] = useState(suggestions[0])
  return (
    <Step index={2}>
      <OnboardingTaskStep suggestions={suggestions} task={task} onTaskChange={setTask} />
    </Step>
  )
}

const FOUND: FoundProject[] = [
  {
    path: '/Users/sam/code/billing',
    name: 'billing',
    agents: ['claude', 'codex'],
    lastTitle: 'Fix rounding on refunds',
    chats: [
      { id: '1', title: 'Fix rounding on refunds', agent: 'claude', at: Date.now() - 7_200_000 }
    ]
  }
]

export const project = defineFixture({
  width: 672,
  render: () => (
    <Step index={0}>
      <OnboardingProjectStep
        project={null}
        projects={[SHOP]}
        found={FOUND}
        onPickFound={noop}
        onStartFresh={noop}
        adding={false}
        onPick={noop}
        onOpenFolder={noop}
        onAddOther={noop}
      />
    </Step>
  )
})

export const helper = defineFixture({
  width: 672,
  render: () => <Helper agents={['claude', 'codex']} />
})

export const helperWithoutAgent = defineFixture({
  width: 672,
  render: () => <Helper agents={[]} />
})

export const task = defineFixture({ width: 672, render: () => <Task /> })
