export type SystemMemoryLevel = 'none' | 'moderate' | 'critical'

const LOW_MEMORY_IDLE_MS = { moderate: 10 * 60_000, critical: 5 * 60_000 }

/** How long an agent sits idle before it is stopped: shorter while this computer is low on memory. */
export function idleMsForMemoryLevel(idleMs: number, level: SystemMemoryLevel): number {
  return level === 'none' ? idleMs : Math.min(idleMs, LOW_MEMORY_IDLE_MS[level])
}
