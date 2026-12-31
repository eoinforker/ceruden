import React, { useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { useConfirmationDialog } from '@/components/dismiss/confirmation/confirmation-dialog-context'
import { UnsealedCredentialNotice } from '@/components/provider-accounts/UnsealedCredentialNotice'
import { useTranslate } from '@/i18n/use-translate'
import { cloudComputerSizeSummary } from '@/runtime/ephemeral-vm/cloud-computer-copy'
import { useCloudComputers } from '@/runtime/ephemeral-vm/use-cloud-computers'
import { useCloudComputerStatus } from '@/runtime/ephemeral-vm/use-cloud-computer-status'
import {
  CLOUD_COMPUTER_PROVIDER_METADATA,
  selectableCloudComputerProviders,
  CLOUD_COMPUTER_SIZES,
  CLOUD_COMPUTER_STOP_HOURS,
  cloudComputerSpecFor,
  type CloudComputerPreferences,
  type CloudComputerProvider,
  type CloudComputerSize,
  type CloudComputerStatus
} from '../../../../../../shared/cloud-computer/cloud-computer'
import { SettingsRow, SettingsSwitchRow } from '../../form-controls/SettingsFormControls'
import { SettingsSegmentedControl } from '../../form-controls/SettingsSegmentedControl'
import { SettingsGroup } from '../../section-layout/SettingsGroup'
import { CloudComputerKeyForm } from './CloudComputerKeyForm'
import { CloudComputerListGroup } from './CloudComputerListGroup'
import { CloudComputerManagedAccountRow } from './CloudComputerManagedAccountRow'
import { CloudComputerSetup } from './CloudComputerSetup'
import { CloudTeamGroup } from './CloudTeamGroup'

const NEVER = 0

/** A machine per workspace, on Ceruden Cloud (managed) or the user's own cloud provider. */
export function CloudComputerSection(): React.JSX.Element | null {
  const t = useTranslate()
  const { status, setStatus, refresh } = useCloudComputerStatus()
  const { list, loading, refresh: refreshList } = useCloudComputers()
  const confirm = useConfirmationDialog()
  const [replacing, setReplacing] = useState(false)
  if (!status) {
    return null
  }
  const provider: CloudComputerProvider = status.provider
  const meta = CLOUD_COMPUTER_PROVIDER_METADATA[provider]
  const run = async (change: () => Promise<CloudComputerStatus>): Promise<void> => {
    try {
      setStatus(await change())
    } catch (error) {
      toast.error(error instanceof Error ? error.message : String(error))
    }
  }
  const setPreferences = (change: Partial<CloudComputerPreferences>): void => {
    const { size, stopAfterHours, shareGitHubSignIn, shareLocalConfig } = status
    const next: CloudComputerPreferences = {
      provider,
      size,
      stopAfterHours,
      shareGitHubSignIn,
      shareLocalConfig,
      ...change
    }
    setReplacing(false)
    void run(() => window.api.cloudComputer.setPreferences(next))
  }
  const saved = status.key === 'saved'
  const keySaved = (): void => {
    setReplacing(false)
    void refresh()
    void refreshList()
  }
  const removeKey = async (): Promise<void> => {
    const count = list?.computers.filter((c) => (c.provider ?? 'boat') === provider).length ?? 0
    const confirmed =
      count === 0 ||
      (await confirm({
        title: t('cloudComputer.provider.removeTitle', 'Remove your {{provider}} key?', {
          provider: meta.shortLabel
        }),
        description: t(
          'cloudComputer.provider.removeDescription',
          '{{count}} cloud computers stay on {{provider}}. Any that are on may keep costing money, and Ceruden can’t put them to sleep or delete them without the key.',
          { count, provider: meta.label }
        ),
        confirmLabel: t('cloudComputer.key.remove', 'Remove'),
        confirmVariant: 'destructive'
      }))
    if (confirmed) {
      await run(() => window.api.cloudComputer.clearKey({ provider }))
      await refreshList()
    }
  }
  const spec = cloudComputerSpecFor(provider, status.size)
  const sizeLabels: Record<CloudComputerSize, string> = {
    small: t('cloudComputer.size.small', 'Small'),
    default: t('cloudComputer.size.default', 'Medium'),
    large: t('cloudComputer.size.large', 'Large'),
    xlarge: t('cloudComputer.size.xlarge', 'Extra large')
  }
  return (
    <div data-settings-section="cloud-computers" className="scroll-mt-8 space-y-6">
      <SettingsGroup
        title={t('cloudComputer.section.title', 'Cloud computers')}
        description={t(
          'cloudComputer.section.about',
          'Give a workspace its own computer in the cloud. Agents keep working there when your laptop is closed.'
        )}
      >
        <SettingsRow
          label={t('cloudComputer.provider.label', 'Provider')}
          description={
            meta.managed
              ? t(
                  'cloudComputer.provider.runByUs',
                  'We run the computer for you, from $15 a month. Bring your own Claude or ChatGPT plan.'
                )
              : meta.hasFreeTier
                ? t(
                    'cloudComputer.provider.freeForOne',
                    'One computer is free on your own {{provider}} account.',
                    { provider: meta.label }
                  )
                : t(
                    'cloudComputer.provider.directBillingDescription',
                    '{{provider}} bills you directly on your own account.',
                    { provider: meta.label }
                  )
          }
          control={
            <SettingsSegmentedControl
              ariaLabel={t('cloudComputer.provider.ariaLabel', 'Cloud computer provider')}
              value={provider}
              onChange={(nextProvider) => setPreferences({ provider: nextProvider })}
              options={selectableCloudComputerProviders(provider).map((id) => {
                const info = CLOUD_COMPUTER_PROVIDER_METADATA[id]
                return {
                  value: id,
                  label: info.freeBadge ? `${info.shortLabel} (${info.freeBadge})` : info.shortLabel
                }
              })}
            />
          }
        />
        {status.key === 'none' ? (
          <CloudComputerSetup provider={provider} onSaved={keySaved} />
        ) : (
          <>
            {status.keyProtection === 'plaintext' ? (
              <div data-settings-row="" className="py-3">
                <UnsealedCredentialNotice
                  protection={status.keyProtection}
                  credentialName={meta.keyLabel}
                />
              </div>
            ) : null}
            {meta.managed && saved ? (
              <CloudComputerManagedAccountRow
                account={status.managedAccount}
                keyHint={status.keyHint}
                onSignOut={() => void removeKey()}
                onChanged={() => void refresh()}
              />
            ) : (
              <SettingsRow
                alignTop={!saved || replacing}
                label={meta.keyLabel}
                description={
                  saved
                    ? t(
                        'cloudComputer.provider.savedKeyDescription',
                        'Saved on this computer, ending in {{hint}}. {{provider}} bills you directly.',
                        { hint: status.keyHint ?? '', provider: meta.label }
                      )
                    : t(
                        'cloudComputer.key.unreadable',
                        'Your saved key can’t be read on this computer. Paste it again.'
                      )
                }
                control={
                  saved && !replacing ? (
                    <div className="flex items-center gap-2">
                      <Button size="sm" variant="outline" onClick={() => setReplacing(true)}>
                        {t('cloudComputer.key.change', 'Change')}
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => void removeKey()}>
                        {t('cloudComputer.key.remove', 'Remove')}
                      </Button>
                    </div>
                  ) : (
                    <CloudComputerKeyForm
                      provider={provider}
                      replacing={saved}
                      onSaved={keySaved}
                      {...(saved ? { onCancel: () => setReplacing(false) } : {})}
                    />
                  )
                }
              />
            )}
            <SettingsRow
              label={t('cloudComputer.size.label', 'Size')}
              description={
                !meta.managed && spec.minimumPlan > 20
                  ? t(
                      'cloudComputer.provider.sizeWithPlan',
                      '{{summary}}. Needs {{provider}}’s ${{plan}} plan.',
                      {
                        summary: cloudComputerSizeSummary(t, status.size, provider),
                        provider: meta.shortLabel,
                        plan: spec.minimumPlan
                      }
                    )
                  : cloudComputerSizeSummary(t, status.size, provider)
              }
              control={
                <SettingsSegmentedControl
                  ariaLabel={t('cloudComputer.size.label', 'Size')}
                  value={status.size}
                  onChange={(size) => setPreferences({ size })}
                  options={(meta.sizes ?? CLOUD_COMPUTER_SIZES).map((value) => ({
                    value,
                    label: sizeLabels[value]
                  }))}
                />
              }
            />
            {meta.hasOwnSleepRules ? null : (
              <SettingsRow
                label={t('cloudComputer.stop.label', 'Sleep after')}
                description={
                  provider === 'boat'
                    ? t(
                        'cloudComputer.stop.about',
                        'A safety net for your bill, counted from when it starts, even if an agent is working. Opening the workspace wakes it. Boat keeps a sleeping computer’s files for at least 14 days, so push work you want to keep. On Boat’s trial it’s always 2 hours.'
                      )
                    : t(
                        'cloudComputer.stop.aboutGeneric',
                        'A safety net for your bill, counted from when it starts, even if an agent is working. Opening the workspace wakes it. Push work you want to keep before a sandbox sleeps.'
                      )
                }
                control={
                  <SettingsSegmentedControl
                    ariaLabel={t('cloudComputer.stop.label', 'Sleep after')}
                    value={status.stopAfterHours ?? NEVER}
                    onChange={(hours) =>
                      setPreferences({
                        stopAfterHours:
                          CLOUD_COMPUTER_STOP_HOURS.find((value) => value === hours) ?? null
                      })
                    }
                    options={CLOUD_COMPUTER_STOP_HOURS.map((hours) => ({
                      value: hours ?? NEVER,
                      label:
                        hours === null
                          ? t('cloudComputer.stop.never', 'Never')
                          : t('cloudComputer.stop.hours', '{{hours}} hours', { hours })
                    }))}
                  />
                }
              />
            )}
            <SettingsSwitchRow
              label={t('cloudComputer.github.label', 'Sign in to GitHub')}
              description={t(
                'cloudComputer.github.description',
                'Copies your GitHub login from this computer to each new cloud computer, so agents there can pull and push. Off, you sign in on each one.'
              )}
              checked={status.shareGitHubSignIn}
              onChange={() => setPreferences({ shareGitHubSignIn: !status.shareGitHubSignIn })}
            />
            <SettingsSwitchRow
              label={t('cloudComputer.handoff.label', 'Sync local MCP servers & skills')}
              description={t(
                'cloudComputer.handoff.description',
                'Copies your local MCP server configs and Ceruden skills to each new cloud computer so agents pick up where your laptop left off.'
              )}
              checked={status.shareLocalConfig}
              onChange={() => setPreferences({ shareLocalConfig: !status.shareLocalConfig })}
            />
          </>
        )}
      </SettingsGroup>
      {meta.managed && status.managedAccount?.plan === 'team' && !status.managedAccount.teamOf ? (
        <CloudTeamGroup account={status.managedAccount} onChanged={() => void refresh()} />
      ) : null}
      {list && (saved || list.computers.length > 0) ? (
        <CloudComputerListGroup list={list} loading={loading} refresh={refreshList} />
      ) : null}
    </div>
  )
}
