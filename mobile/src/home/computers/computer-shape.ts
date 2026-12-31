import type { HostMachine } from '../../../../src/shared/execution-host/host-machine-line'

export type ComputerShape = 'laptop' | 'screen' | 'mini' | 'studio' | 'tower' | 'server'

/** Which drawing stands for a computer; one that hasn't said what it is gets the all-in-one screen. */
export function computerShape(
  machine: HostMachine | null | undefined,
  platform: NodeJS.Platform | null | undefined
): ComputerShape {
  if (!machine) {
    return 'screen'
  }
  if (machine.kind !== 'desktop') {
    return machine.kind
  }
  const model = machine.model ?? ''
  if (/mac studio/i.test(model)) {
    return 'studio'
  }
  if (/\b(mini|nuc|tiny|micro)\b/i.test(model)) {
    return 'mini'
  }
  if (/mac pro\b/i.test(model)) {
    return 'tower'
  }
  return platform === 'darwin' ? 'screen' : 'tower'
}

/** The same computer always wears the same wallpaper, and two of them usually differ. */
export function wallpaperIndex(hostId: string, count: number): number {
  let hash = 0
  for (const char of hostId) {
    hash = (hash * 31 + (char.codePointAt(0) ?? 0)) >>> 0
  }
  return hash % count
}
