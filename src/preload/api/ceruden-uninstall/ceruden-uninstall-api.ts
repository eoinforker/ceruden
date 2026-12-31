import type {
  CerudenUninstallCommitPlanResult,
  CerudenUninstallFinishAction,
  CerudenUninstallPlan,
  CerudenUninstallRunStepArgs,
  CerudenUninstallStep
} from '../../../shared/uninstall/ceruden-uninstall-types'

export type CerudenUninstallApi = {
  /** Reopening Settings replays the result of a completed cleanup. */
  getPlan: () => Promise<CerudenUninstallPlan & { completed?: true }>
  /** Revalidate and run the entire confirmed plan, or ask to reconfirm. */
  commitPlan: (
    planId: string,
    onProgress: (plan: CerudenUninstallPlan, step: CerudenUninstallStep) => void
  ) => Promise<CerudenUninstallCommitPlanResult>
  /** Runs one step and returns the whole plan with that step's entries updated. */
  runStep: (
    args: CerudenUninstallRunStepArgs & { planId: string }
  ) => Promise<CerudenUninstallCommitPlanResult>
  finish: (
    action: CerudenUninstallFinishAction,
    planId: string
  ) => Promise<CerudenUninstallPlan | null>
}
