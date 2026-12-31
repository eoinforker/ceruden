import { homedir } from 'node:os'
import path from 'node:path'

/** The suite's helper that types, clicks and reads the screen. */
export const helperOf = (suite) => path.join(suite, 'bench/native/bin/ademark-native')
/** Where the suite looks for the app data it starts every run from. */
export const SEED = path.join(
  homedir(),
  'ademark-private/seeds/ceruden/home/Library/Application Support/ceruden'
)
