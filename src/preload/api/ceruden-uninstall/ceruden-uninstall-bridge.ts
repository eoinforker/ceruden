import { ipcRenderer } from 'electron'
import type {
  CerudenUninstallCommitPlanResult,
  CerudenUninstallFinishAction,
  CerudenUninstallPlan,
  CerudenUninstallRunStepArgs,
  CerudenUninstallStep
} from '../../../shared/uninstall/ceruden-uninstall-types'
import type { PreloadApi } from '../../api-types'

export const cerudenUninstallApi = {
  getPlan: (): Promise<CerudenUninstallPlan> => ipcRenderer.invoke('cerudenUninstall:getPlan'),
  commitPlan: async (planId, onProgress): Promise<CerudenUninstallCommitPlanResult> => {
    const listener = (
      _event: Electron.IpcRendererEvent,
      plan: CerudenUninstallPlan,
      step: CerudenUninstallStep
    ): void => {
      if (plan.planId === planId) {
        onProgress(plan, step)
      }
    }
    ipcRenderer.on('cerudenUninstall:progress', listener)
    try {
      return await ipcRenderer.invoke('cerudenUninstall:commitPlan', planId)
    } finally {
      ipcRenderer.removeListener('cerudenUninstall:progress', listener)
    }
  },
  runStep: (
    args: CerudenUninstallRunStepArgs & { planId: string }
  ): Promise<CerudenUninstallCommitPlanResult> =>
    ipcRenderer.invoke('cerudenUninstall:runStep', args),
  finish: (
    action: CerudenUninstallFinishAction,
    planId: string
  ): Promise<CerudenUninstallPlan | null> =>
    ipcRenderer.invoke('cerudenUninstall:finish', action, planId)
} satisfies PreloadApi['cerudenUninstall']
