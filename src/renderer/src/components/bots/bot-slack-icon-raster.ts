// A mascot's look drawn once as the 512 px PNG its bot's Slack/Telegram app shows.
import { encodeBase64Bytes } from '@/lib/base64-bytes'
import { BOT_AVATAR_SIZE, type BotMascotId } from '../../../../shared/bot-avatar'
import { DEFAULT_BOT_AVATAR_COLOR } from '../../../../shared/bots/bot-avatar-color'
import type { BotAvatarOutfit } from '../../../../shared/bots/bot-avatar-outfit'
import { BOT_MASCOT_URLS } from './bot-mascots'

async function loadImage(src: string): Promise<HTMLImageElement> {
  const image = new Image(BOT_AVATAR_SIZE, BOT_AVATAR_SIZE)
  image.src = src
  await image.decode()
  return image
}

/** Base64 PNG of the look; null when its art can't be read. */
export async function drawBotSlackIcon(
  id: BotMascotId,
  color: string | null,
  _outfit: BotAvatarOutfit | null
): Promise<string | null> {
  const tile = color && color !== DEFAULT_BOT_AVATAR_COLOR ? color : null
  // Ceruden mascots are self-contained studio portraits; render directly at 512px.
  const mascot = await loadImage(BOT_MASCOT_URLS[id]).catch(() => null)
  if (!mascot) {
    return null
  }
  const canvas = document.createElement('canvas')
  canvas.width = BOT_AVATAR_SIZE
  canvas.height = BOT_AVATAR_SIZE
  try {
    const context = canvas.getContext('2d')
    if (!context) {
      return null
    }
    if (tile) {
      context.fillStyle = tile
      context.fillRect(0, 0, BOT_AVATAR_SIZE, BOT_AVATAR_SIZE)
    }
    context.imageSmoothingQuality = 'high'
    context.drawImage(mascot, 0, 0, BOT_AVATAR_SIZE, BOT_AVATAR_SIZE)
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'))
    if (!blob) {
      return null
    }
    return encodeBase64Bytes(new Uint8Array(await blob.arrayBuffer()))
  } finally {
    canvas.width = 0
    canvas.height = 0
  }
}
