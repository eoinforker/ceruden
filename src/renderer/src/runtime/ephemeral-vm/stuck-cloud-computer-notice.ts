import { toast } from 'sonner'
import { translate } from '@/i18n/i18n'
import { useAppStore } from '../../store'
import { isCloudComputerRecipe } from '../../../../shared/cloud-computer/cloud-computer'
import type { EphemeralVmRuntimeRecord } from '../../../../shared/remote-runtime/ephemeral-vm-store/ephemeral-vm-runtimes'
import { ephemeralVmCleanupErrorText } from './ephemeral-vm-error-copy'

const TOAST_ID = 'stuck-cloud-computer'
const warned = new Set<string>()

/** Says once per computer that a delete failed, wherever it was asked for: it may still cost money. */
export function warnAboutStuckCloudComputers(records: readonly EphemeralVmRuntimeRecord[]): void {
  const stuck = records.filter(
    (record) => isCloudComputerRecipe({ id: record.recipeId }) && record.status === 'cleanup_failed'
  )
  if (stuck.length === 0 && warned.size > 0) {
    warned.clear()
    toast.dismiss(TOAST_ID)
  }
  const fresh = stuck.find(({ id }) => !warned.has(id))
  if (!fresh) {
    return
  }
  stuck.forEach(({ id }) => warned.add(id))
  toast.warning(
    translate('cloudComputer.stuck.title', 'A cloud computer may still be costing you money'),
    {
      id: TOAST_ID,
      duration: Infinity,
      description: [
        ephemeralVmCleanupErrorText(fresh),
        translate(
          'cloudComputer.stuck.retrying',
          'Ceruden keeps trying to delete it while it’s open.'
        )
      ]
        .filter(Boolean)
        .join(' '),
      action: {
        label: translate('cloudComputer.stuck.show', 'Show it'),
        onClick: () => {
          const { openSettingsPage, openSettingsTarget } = useAppStore.getState()
          openSettingsTarget({ pane: 'servers', repoId: null, sectionId: 'cloud-computers' })
          openSettingsPage()
        }
      }
    }
  )
}
