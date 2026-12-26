import type { Translate } from '@/i18n/use-translate'
import type {
  CerudenCloudAccountChange,
  CerudenCloudPlan
} from '../../../../../../shared/cloud-computer/cloud-computer'

/** What went wrong, in words for the person, or null when it worked. */
export async function changeCloudAccount(
  change: CerudenCloudAccountChange
): Promise<string | null> {
  try {
    const result = await window.api.cloudComputer.changeAccount(change)
    return result.ok ? null : result.error
  } catch (error) {
    return error instanceof Error ? error.message : String(error)
  }
}

export function cloudPlanName(t: Translate, plan: CerudenCloudPlan): string {
  switch (plan) {
    case 'cloud':
      return t('cloudComputer.plan.cloud', 'Cloud')
    case 'pro':
      return t('cloudComputer.plan.pro', 'Pro')
    case 'team':
      return t('cloudComputer.plan.team', 'Team')
  }
}
