import React, { useState } from 'react'
import { Loader2, RefreshCw } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useConfirmationDialog } from '@/components/dismiss/confirmation/confirmation-dialog-context'
import { runSleepWorktrees } from '@/components/sidebar/workspace-actions/sleep/sleep-worktree-flow'
import { useMountedRef } from '@/hooks/useMountedRef'
import { useTranslate, type Translate } from '@/i18n/use-translate'
import { cloudComputerName } from '@/runtime/ephemeral-vm/cloud-computer-copy'
import { ephemeralVmErrorText } from '@/runtime/ephemeral-vm/ephemeral-vm-error-copy'
import {
  CLOUD_COMPUTER_PROVIDER_METADATA,
  DEFAULT_CLOUD_COMPUTER_PROVIDER,
  cloudComputerSpecFor,
  type CloudComputer,
  type CloudComputerActionResult,
  type CloudComputerList
} from '../../../../../../shared/cloud-computer/cloud-computer'
import { SettingsGroup } from '../../section-layout/SettingsGroup'
import { CloudComputerRow } from './CloudComputerRow'

function summary(list: CloudComputerList, t: Translate): string {
  if (list.failure) {
    return ephemeralVmErrorText(list.failure)
  }
  const on = list.computers.filter(({ state }) => state === 'on')
  if (list.computers.some(({ state }) => state === 'unknown')) {
    return t(
      'cloudComputer.list.needsKey',
      'Add your key to check these. Any that are on still cost money.'
    )
  }
  if (list.computers.some(({ state }) => state === 'gone')) {
    return t(
      'cloudComputer.list.missing',
      'Some aren’t on this account. If you changed accounts, they may still cost money on the old one.'
    )
  }
  if (on.length === 0) {
    return t('cloudComputer.list.noneOn', 'None are on, so nothing is adding up right now.')
  }
  const directOn = on.filter(
    ({ provider }) =>
      !CLOUD_COMPUTER_PROVIDER_METADATA[provider ?? DEFAULT_CLOUD_COMPUTER_PROVIDER].managed
  )
  const hourly = directOn.reduce((sum, { size, provider }) => {
    if (!size) {
      return sum
    }
    const rate = Number(
      cloudComputerSpecFor(provider ?? DEFAULT_CLOUD_COMPUTER_PROVIDER, size).dollarsPerHour
    )
    return Number.isFinite(rate) ? sum + rate : sum
  }, 0)
  if (directOn.length === 0) {
    return t('cloudComputer.list.onIncluded', '{{count}} on, included in your monthly hours.', {
      count: on.length
    })
  }
  return t('cloudComputer.list.onCosting', '{{count}} on, using up to ${{price}} an hour.', {
    count: on.length,
    price: hourly.toFixed(3)
  })
}

async function report(call: Promise<CloudComputerActionResult>): Promise<void> {
  const result = await call
  if (!result.ok) {
    toast.error(ephemeralVmErrorText(result))
  }
}

/** Every computer Ceruden started across configured cloud providers, including ones no workspace uses. */
export function CloudComputerListGroup({
  list,
  loading,
  refresh
}: {
  list: CloudComputerList
  loading: boolean
  refresh: () => Promise<void>
}): React.JSX.Element {
  const t = useTranslate()
  const mountedRef = useMountedRef()
  const confirm = useConfirmationDialog()
  const [busyKeys, setBusyKeys] = useState<ReadonlySet<string>>(() => new Set())
  const run = async (computer: CloudComputer, act: () => Promise<unknown>): Promise<void> => {
    const key = keyOf(computer)
    setBusyKeys((current) => new Set(current).add(key))
    try {
      await act()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : String(error))
    }
    await refresh()
    if (mountedRef.current) {
      setBusyKeys((current) => {
        if (!current.has(key)) {
          return current
        }
        const next = new Set(current)
        next.delete(key)
        return next
      })
    }
  }
  const sleep = (computer: CloudComputer): Promise<void> =>
    run(computer, async () => {
      if (computer.workspaceId) {
        await runSleepWorktrees([computer.workspaceId])
      } else if (computer.machineId) {
        await report(
          window.api.cloudComputer.sleep({
            machineId: computer.machineId,
            provider: computer.provider
          })
        )
      }
    })
  const remove = async (computer: CloudComputer): Promise<void> => {
    const name = computer.name || cloudComputerName(t)
    const confirmed = await confirm({
      title: t('cloudComputer.list.deleteTitle', 'Delete “{{name}}”?', { name }),
      description: computer.fromElsewhere
        ? t(
            'cloudComputer.list.deleteElsewhere',
            'Another computer started this one and may still be using it. This deletes it and every file on it.'
          )
        : t(
            'cloudComputer.list.deleteDescription',
            'This deletes the computer and every file on it. Push anything you want to keep first.'
          ),
      confirmLabel: t('cloudComputer.list.delete', 'Delete'),
      confirmVariant: 'destructive'
    })
    if (!confirmed) {
      return
    }
    await run(computer, async () => {
      if (computer.runtimeId) {
        await window.api.ephemeralVm.cleanup({ runtimeId: computer.runtimeId })
      } else if (computer.machineId) {
        await report(
          window.api.cloudComputer.remove({
            machineId: computer.machineId,
            provider: computer.provider
          })
        )
      }
    })
  }
  const forget = async (computer: CloudComputer): Promise<void> => {
    const { runtimeId } = computer
    const confirmed =
      runtimeId !== null &&
      (await confirm({
        title: t('cloudComputer.list.forgetTitle', 'Stop tracking this computer?'),
        description: t(
          'cloudComputer.list.forgetAnyAccount',
          'Ceruden can’t reach the account it’s on. If it still exists it may keep costing money until you delete it on the provider’s site.'
        ),
        confirmLabel: t('cloudComputer.list.forget', 'Remove from list'),
        confirmVariant: 'destructive'
      }))
    if (confirmed) {
      await run(computer, () => window.api.cloudComputer.forget({ runtimeId }))
    }
  }
  return (
    <SettingsGroup
      title={t('cloudComputer.list.title', 'Your cloud computers')}
      description={summary(list, t)}
      action={
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              aria-label={t('cloudComputer.list.refresh', 'Check again')}
              disabled={loading}
              onClick={() => void refresh()}
            >
              {loading ? <Loader2 className="animate-spin" /> : <RefreshCw />}
            </Button>
          </TooltipTrigger>
          <TooltipContent side="top" sideOffset={4}>
            {t('cloudComputer.list.refresh', 'Check again')}
          </TooltipContent>
        </Tooltip>
      }
    >
      {list.computers.length === 0 ? (
        <p data-settings-row="" className="py-4 text-xs text-muted-foreground">
          {t(
            'cloudComputer.list.empty',
            'None yet. To start one, create a workspace and choose Cloud computer under Run on.'
          )}
        </p>
      ) : (
        list.computers.map((computer) => (
          <CloudComputerRow
            key={keyOf(computer)}
            computer={computer}
            busy={busyKeys.has(keyOf(computer))}
            onSleep={() => void sleep(computer)}
            onDelete={() => void remove(computer)}
            onForget={() => void forget(computer)}
          />
        ))
      )}
    </SettingsGroup>
  )
}

function keyOf(computer: CloudComputer): string {
  return [
    computer.provider ?? DEFAULT_CLOUD_COMPUTER_PROVIDER,
    computer.runtimeId ?? '',
    computer.machineId ?? '',
    computer.name ?? ''
  ].join(':')
}
