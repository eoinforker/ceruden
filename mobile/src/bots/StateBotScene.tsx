import { Image, StyleSheet, useWindowDimensions, View } from 'react-native'
import { STATE_BOT_PICTURES } from './state-bot-pictures'

/** Which creature stands for which moment, and its colour: the same one always means the same thing. */
const STATE_BOT_COLORS = {
  allClear: '#c5dfb5',
  schedule: '#f6e3a1',
  usage: '#c9b8e8',
  offline: '#8fa3b8',
  tasks: '#b5e3d8',
  artifacts: '#f4c4cf',
  camera: '#f8cfa8',
  lost: '#c9b8e8'
} as const satisfies Record<keyof typeof STATE_BOT_PICTURES, string>

export type StateBot = keyof typeof STATE_BOT_PICTURES

const WIDTH = 216
const HEIGHT = 144
const BOT_SIZE = 120
const RINGS = [330, 238, 146]
// Landscape and split screens need the room for the words and the button.
const MIN_WINDOW_HEIGHT = 560

/** The picture over an empty or waiting screen. */
export function StateBotScene({ bot }: { bot: StateBot }) {
  const { height, fontScale } = useWindowDimensions()
  if (height < MIN_WINDOW_HEIGHT * Math.min(1.5, Math.max(1, fontScale))) {
    return null
  }
  return (
    <View style={[styles.scene, { backgroundColor: STATE_BOT_COLORS[bot] }]}>
      {RINGS.map((size) => (
        <View
          key={size}
          style={[
            styles.ring,
            {
              width: size,
              height: size,
              left: (WIDTH - size) / 2,
              // Centred on the creature's face.
              top: HEIGHT - BOT_SIZE / 2 - size / 2
            }
          ]}
        />
      ))}
      <Image source={STATE_BOT_PICTURES[bot]} style={styles.bot} accessible={false} />
    </View>
  )
}

const styles = StyleSheet.create({
  scene: {
    width: WIDTH,
    height: HEIGHT,
    borderRadius: 28,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'flex-end'
  },
  ring: {
    position: 'absolute',
    borderRadius: 999,
    borderWidth: 23,
    borderColor: 'rgba(255, 255, 255, 0.3)'
  },
  bot: { width: BOT_SIZE, height: BOT_SIZE }
})
