import type React from 'react'
import { defineFixture, type ComponentFixture } from '../../component-fixtures/component-fixture'
import { BOT_MASCOT_IDS } from '../../../../shared/bot-avatar'
import { BOT_AVATAR_COLORS } from '../../../../shared/bots/bot-avatar-color'
import { DressedBotMascotTile } from './BotMascotBitmapTile'

function AvatarGallery(): React.JSX.Element {
  return (
    <div className="flex flex-col gap-6 bg-background p-6 text-foreground">
      <section className="flex flex-col gap-3">
        <h2 className="text-sm font-medium">Ceru and Den mascots (48px)</h2>
        <div className="grid grid-cols-5 gap-4">
          {BOT_MASCOT_IDS.map((id, index) => {
            const color = BOT_AVATAR_COLORS[index % BOT_AVATAR_COLORS.length]
            return (
              <figure key={id} className="flex flex-col items-center gap-1.5">
                <DressedBotMascotTile
                  id={id}
                  color={color}
                  outfit="reviewer"
                  className="size-12 rounded-xl"
                />
                <figcaption className="font-mono text-xs text-muted-foreground">{id}</figcaption>
              </figure>
            )
          })}
        </div>
      </section>
      <section className="flex flex-col gap-3">
        <h2 className="text-sm font-medium">Sidebar size — 24px</h2>
        <div className="flex flex-wrap items-center gap-2.5">
          {BOT_MASCOT_IDS.map((id, index) => {
            const color = BOT_AVATAR_COLORS[index % BOT_AVATAR_COLORS.length]
            return (
              <DressedBotMascotTile key={id} id={id} color={color} className="size-6 rounded-md" />
            )
          })}
        </div>
      </section>
    </div>
  )
}

async function waitForMascotImages(): Promise<void> {
  await Promise.all(
    Array.from(document.images).map((img) =>
      img.complete
        ? img.decode().catch(() => {})
        : new Promise<void>((resolve) => {
            img.addEventListener('load', () => resolve(), { once: true })
            img.addEventListener('error', () => resolve(), { once: true })
          })
    )
  )
  await new Promise((resolve) => setTimeout(resolve, 250))
}

export const gallery: ComponentFixture = defineFixture({
  width: 560,
  interact: waitForMascotImages,
  render: () => <AvatarGallery />
})
