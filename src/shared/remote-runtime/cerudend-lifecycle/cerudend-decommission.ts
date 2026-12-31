import type { CerudendManagedRefusal } from './cerudend-managed-runtime'
import type { CerudendDaemonRetirementVerdict } from './cerudend-stop-request'

export type CerudendDecommissionResult =
  | {
      outcome: 'decommissioned'
      version: string
      /** The daemon's fate: `retired`, or kept with its terminals (`live`/`unverifiable`). */
      retirement: CerudendDaemonRetirementVerdict
    }
  | CerudendManagedRefusal
