import dusk from '@/assets/walls/dusk.webp'
import ember from '@/assets/walls/ember.webp'
import gold from '@/assets/walls/gold.webp'
import night from '@/assets/walls/night.webp'
import pine from '@/assets/walls/pine.webp'
import rose from '@/assets/walls/rose.webp'
import sky from '@/assets/walls/sky.webp'
import { repoColorHue } from '../../../../shared/repository/appearance/repo-badge-color'

/** Upper bound of each wall's slice of the color wheel, in degrees. */
const WALL_BY_HUE: readonly (readonly [number, string])[] = [
  [12, rose],
  [36, ember],
  [68, gold],
  [178, pine],
  [240, sky],
  [305, dusk],
  [360, rose]
]

/** The wall nearest a project's color; no color, or gray, gets the plain night wall. */
export function projectWallFor(color: string | null): string {
  const hue = color === null ? null : repoColorHue(color)
  return hue === null ? night : (WALL_BY_HUE.find(([end]) => hue <= end)?.[1] ?? rose)
}
