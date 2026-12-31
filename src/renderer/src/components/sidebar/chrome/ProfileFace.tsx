import React from 'react'
import { isBotMascotId, PICKABLE_BOT_MASCOT_IDS } from '../../../../../shared/bot-avatar'
import { BotMascotBitmapTile } from '@/components/bots/BotMascotBitmapTile'
import {
  DropdownMenuItem,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger
} from '@/components/ui/dropdown-menu'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import { appStoreActions } from '@/store/actions'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { steadyIndex } from '../workspace-card/crew/crew-face'

function useProfileFaceId() {
  const chosen = useAppStoreKey('settings', (settings) => settings?.profileFace)
  const identity = useAppStoreKey(
    'cerudenProfileAuthStatus',
    (status) => status?.cloud?.userId ?? status?.activeProfileId ?? ''
  )
  return chosen && isBotMascotId(chosen)
    ? chosen
    : PICKABLE_BOT_MASCOT_IDS[steadyIndex(identity, PICKABLE_BOT_MASCOT_IDS.length)]
}

export function ProfileFace({ className }: { className?: string }): React.JSX.Element {
  return (
    <BotMascotBitmapTile
      id={useProfileFaceId()}
      color={null}
      className={cn('rounded-full', className)}
    />
  )
}

export function ProfileFaceMenu(): React.JSX.Element {
  const t = useTranslate()
  const current = useProfileFaceId()
  return (
    <DropdownMenuSub>
      <DropdownMenuSubTrigger>
        <ProfileFace className="size-3.5" />
        {t('sidebar.profile.changeFace', 'Change your face')}
      </DropdownMenuSubTrigger>
      <DropdownMenuSubContent>
        <div className="grid grid-cols-5">
          {PICKABLE_BOT_MASCOT_IDS.map((id, index) => (
            <DropdownMenuItem
              key={id}
              role="menuitemradio"
              aria-checked={id === current}
              aria-label={t('sidebar.profile.face', 'Face {{number}}', { number: index + 1 })}
              onSelect={(event) => {
                event.preventDefault()
                void appStoreActions.updateSettings({ profileFace: id })
              }}
            >
              <BotMascotBitmapTile
                id={id}
                color={null}
                className={cn('size-8 rounded-full', id === current && 'ring-2 ring-ring')}
              />
            </DropdownMenuItem>
          ))}
        </div>
      </DropdownMenuSubContent>
    </DropdownMenuSub>
  )
}
