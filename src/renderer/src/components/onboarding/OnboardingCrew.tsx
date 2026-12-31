import { useEffect, useRef } from 'react'
import { LivingMascot } from '@/components/bots/LivingMascot'
import { cn } from '@/lib/class-names'
import type { BotMascotId } from '../../../../shared/bot-avatar'
import {
  ONBOARDING_BOT_IDS,
  onboardingBotTemplate,
  type OnboardingHelper
} from './onboarding-first-tasks'

const VISITOR: BotMascotId = 'T1'
const BLINK_DELAYS = ['-1.2s', '-3.4s', '-0.4s', '-2.5s', '-4.3s']

/** Far enough that a head turns gently instead of snapping as the pointer passes over it. */
const FULL_GLANCE_PX = 260

/** The bots looking over the window: all of them, or once one is on the job, only that one. */
export function OnboardingCrew({
  shown
}: {
  shown: 'all' | 'visitor' | OnboardingHelper
}): React.JSX.Element {
  const crew = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const look = (event: PointerEvent): void => {
      for (const member of crew.current?.children ?? []) {
        if (member instanceof HTMLElement) {
          const box = member.getBoundingClientRect()
          const dx = event.clientX - (box.left + box.width / 2)
          member.style.setProperty('--look-x', String(dx / Math.max(FULL_GLANCE_PX, Math.abs(dx))))
        }
      }
    }
    window.addEventListener('pointermove', look, { passive: true })
    return () => window.removeEventListener('pointermove', look)
  }, [])
  const members = [
    ...ONBOARDING_BOT_IDS.map((bot) => ({ bot, mascot: onboardingBotTemplate(bot)?.mascot })),
    { bot: 'visitor' as const, mascot: VISITOR }
  ]
  return (
    <div ref={crew} className="flex items-end gap-1">
      {members.map(({ bot, mascot }, index) =>
        mascot ? (
          <div
            key={mascot}
            className={cn(
              'onboarding-crew-member',
              shown !== 'all' && shown !== bot && 'translate-y-full'
            )}
          >
            <LivingMascot
              id={mascot}
              blinkDelay={BLINK_DELAYS[index]}
              className="pointer-events-auto size-26"
            />
          </div>
        ) : null
      )}
    </div>
  )
}
