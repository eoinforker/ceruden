import { defineFixture } from '../../../../component-fixtures/component-fixture'
import { ConfirmationDialogProvider } from '@/components/dismiss/confirmation/confirmation-dialog'
import type {
  CerudenCloudAccountSummary,
  CerudenCloudTeam
} from '../../../../../../shared/cloud-computer/cloud-computer'
import { CloudComputerManagedAccountRow } from './CloudComputerManagedAccountRow'
import { CloudPlanDialog } from './CloudPlanDialog'
import { CloudTeamGroup } from './CloudTeamGroup'

const account: CerudenCloudAccountSummary = {
  userId: 'usr_1',
  handle: 'maya',
  plan: 'team',
  usedHours: 212.4,
  includedHours: 2000,
  extraHours: 0,
  canBuyHours: true,
  renewsAt: Date.UTC(2027, 0, 20),
  on: 2,
  maxOn: 10,
  canSubscribe: true,
  seats: 4,
  teamOf: null,
  periodLeft: 0.5,
  plans: [
    { id: 'cloud', dollars: 15, hours: 200, maxOn: 5 },
    { id: 'pro', dollars: 39, hours: 600, maxOn: 10 },
    { id: 'team', dollars: 45, hours: 500, maxOn: 10 }
  ]
}
const team: CerudenCloudTeam = {
  seats: 4,
  people: [
    { githubId: '1', handle: 'theo', hasJoined: true, usedHours: 61.3 },
    { githubId: '2', handle: 'priya-n', hasJoined: false, usedHours: 0 }
  ]
}
const answerWith = (value: CerudenCloudTeam) => () => {
  Object.assign(window.api, {
    cloudComputer: { ...window.api.cloudComputer, team: async () => value }
  })
}
const nothing = (): void => {}

export const owner = defineFixture({
  width: 720,
  setup: answerWith(team),
  render: () => (
    <ConfirmationDialogProvider>
      <div className="space-y-6 p-6">
        <CloudComputerManagedAccountRow
          account={account}
          keyHint={null}
          onSignOut={nothing}
          onChanged={nothing}
        />
        <CloudTeamGroup account={account} onChanged={nothing} />
      </div>
    </ConfirmationDialogProvider>
  )
})

export const member = defineFixture({
  width: 720,
  render: () => (
    <ConfirmationDialogProvider>
      <div className="p-6">
        <CloudComputerManagedAccountRow
          account={{ ...account, handle: 'theo', teamOf: 'maya' }}
          keyHint={null}
          onSignOut={nothing}
          onChanged={nothing}
        />
      </div>
    </ConfirmationDialogProvider>
  )
})

const dialog = (shown: CerudenCloudAccountSummary, seatsTaken: number) => () => (
  <div className="h-96">
    <CloudPlanDialog
      account={shown}
      seatsTaken={seatsTaken}
      open
      onOpenChange={nothing}
      onChanged={nothing}
    />
  </div>
)

export const changePlan = defineFixture({
  width: 560,
  render: dialog({ ...account, plan: 'cloud', seats: 1 }, 1)
})

export const changeSeats = defineFixture({ width: 560, render: dialog(account, 3) })
