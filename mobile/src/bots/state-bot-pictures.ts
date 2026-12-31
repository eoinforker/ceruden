import type { ImageSourcePropType } from 'react-native'

// Named here, not through the mascot tables: every page draws a state, so what it loads stays small.
export const STATE_BOT_PICTURES = {
  allClear: require('../../../src/shared/bot-mascots/N1.webp'),
  schedule: require('../../../src/shared/bot-mascots/G1.webp'),
  usage: require('../../../src/shared/bot-mascots/A1.webp'),
  offline: require('../../../src/shared/bot-mascots/S2.webp'),
  tasks: require('../../../src/shared/bot-mascots/O1.webp'),
  artifacts: require('../../../src/shared/bot-mascots/F1.webp'),
  camera: require('../../../src/shared/bot-mascots/K2.webp'),
  lost: require('../../../src/shared/bot-mascots/L2.webp')
} satisfies Record<string, ImageSourcePropType>
