import { Image, StyleSheet, Text, View } from 'react-native'
import { themedStyleSheet, useThemedStyles } from '../theme/themed-styles'
import type { MobileBotAvatarSource } from './host-bot-row-facts'
import { useBotAvatarUpload } from './bot-avatar-uploads'
import { mobileBotMascotAsset, mobileBotMascotRimAsset } from './mobile-bot-mascot-assets'
import {
  DEFAULT_BOT_AVATAR_COLOR,
  isDarkBotAvatarColor
} from '../../../src/shared/bots/bot-avatar-color'

/** A bot at the top of a page (create, identity, import, share); an inline one, beside rows, takes 48. */
export const BOT_HERO_FACE = 72
export const BOT_INLINE_FACE = 48

/** The bot's picture as the desktop sidebar draws it: a mascot, its upload, or its emoji or initial. */
export function MobileBotAvatar({
  avatar,
  size = 16,
  circular = false
}: {
  avatar: MobileBotAvatarSource
  size?: number
  circular?: boolean
}) {
  const styles = useThemedStyles(stylesSheet)
  const upload = useBotAvatarUpload(
    avatar.kind === 'upload' ? avatar.botId : null,
    avatar.kind === 'upload' ? avatar.avatar : null,
    avatar.kind === 'upload' ? avatar.hostKey : undefined
  )
  const frame = { width: size, height: size, borderRadius: circular ? size / 2 : size / 4 }
  const picture = (uri: string) => (
    <Image source={{ uri }} style={[styles.tile, frame]} accessibilityIgnoresInvertColors />
  )
  if (avatar.kind === 'image') {
    return picture(avatar.uri)
  }
  if (upload) {
    return picture(upload)
  }
  if (avatar.kind !== 'mascot') {
    return (
      <View style={[styles.tile, frame]}>
        <Text style={[styles.letter, { fontSize: Math.round(size * 0.6) }]}>{avatar.text}</Text>
      </View>
    )
  }
  // The mascot pictures are transparent: their tile color goes behind, and on a dark one the light rim.
  // Legacy outfit sprite sheets are skipped because Ceruden mascots are self-contained studio portraits.
  const color = avatar.color ?? DEFAULT_BOT_AVATAR_COLOR
  // A bundled picture keeps its own pixel size unless told otherwise.
  const layer = { width: size, height: size }
  return (
    <View style={[styles.tile, frame, { backgroundColor: color }]}>
      {isDarkBotAvatarColor(color) ? (
        <Image
          source={mobileBotMascotRimAsset(avatar.id)}
          style={[StyleSheet.absoluteFill, layer]}
          accessibilityIgnoresInvertColors
        />
      ) : null}
      <Image
        source={mobileBotMascotAsset(avatar.id)}
        style={[StyleSheet.absoluteFill, layer]}
        accessibilityIgnoresInvertColors
      />
    </View>
  )
}

const stylesSheet = themedStyleSheet((colors) => ({
  tile: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.bgRaised,
    overflow: 'hidden'
  },
  letter: {
    color: colors.textSecondary,
    fontWeight: '600'
  }
}))
