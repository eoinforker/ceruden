// Per-bot "Who keeps memory" segmented switch (Ceruden vs Managed by agent) + background-run note.
import { useContext } from 'react'
import { ShieldCheck } from 'lucide-react'
import { useTranslate } from '@/i18n/use-translate'
import type { Bot } from '../../../../../shared/bot-types'
import { botMemoryOwner, type BotMemoryOwner } from '../../../../../shared/bots/bot-memory-owner'
import type { BotUpdateParams } from '../../../../../shared/rpc-contract/bots-params'
import {
  SettingsControlsOffContext,
  SettingsInsetGroup
} from '@/components/bots/settings-view/BotSettingsRows'
import { SettingsSegmentedControl } from '../form-controls/SettingsSegmentedControl'

type Update = (updates: BotUpdateParams['updates']) => Promise<Bot | null>

export function BotMemoryOwnerCard({
  bot,
  update
}: {
  bot: Bot
  update: Update
}): React.JSX.Element {
  const t = useTranslate()
  const controlsOff = useContext(SettingsControlsOffContext)
  const owner = botMemoryOwner(bot)
  const title = t('settings.bots.memoryOwner.title', 'Who keeps memory')
  const description =
    owner === 'agent'
      ? t(
          'settings.bots.memoryOwner.agentDescription',
          'Let the agent manage its own memory so two stores never drift apart.'
        )
      : t(
          'settings.bots.memoryOwner.cerudenDescription',
          'Ceruden saves facts in MEMORY.md and shares them in every chat.'
        )
  return (
    <SettingsInsetGroup
      title={title}
      foot={
        <span className="flex items-start gap-1.5">
          <ShieldCheck className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" />
          <span>
            {t(
              'settings.bots.memoryOwner.backgroundProtection',
              'Background runs cannot directly overwrite MEMORY.md. Proposed notes are quarantined in memory/proposed.md for review.'
            )}
          </span>
        </span>
      }
    >
      <div className="flex flex-col gap-2 p-3">
        <SettingsSegmentedControl<BotMemoryOwner>
          value={owner}
          onChange={(next) => {
            if (next !== owner) {
              void update({ memoryOwner: next })
            }
          }}
          ariaLabel={title}
          size="sm"
          equalWidth
          options={[
            {
              value: 'ceruden',
              label: t('settings.bots.memoryOwner.ceruden', 'Ceruden'),
              disabled: controlsOff
            },
            {
              value: 'agent',
              label: t('settings.bots.memoryOwner.agent', 'Managed by agent'),
              disabled: controlsOff
            }
          ]}
        />
        <p className="text-xs leading-4 text-muted-foreground">{description}</p>
      </div>
    </SettingsInsetGroup>
  )
}
