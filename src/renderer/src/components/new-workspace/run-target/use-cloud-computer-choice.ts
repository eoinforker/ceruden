import { useCallback, useEffect, useRef } from 'react'
import { toast } from 'sonner'
import { useTranslate } from '@/i18n/use-translate'
import { openAppHttpLink } from '@/lib/browser/navigation/app-http-link-open'
import { cloudComputerDetail, cloudComputerName } from '@/runtime/ephemeral-vm/cloud-computer-copy'
import { useCloudComputerStatus } from '@/runtime/ephemeral-vm/use-cloud-computer-status'
import {
  CLOUD_COMPUTER_PROVIDER_METADATA,
  CLOUD_COMPUTER_RECIPE_ID,
  isCloudComputerRecipe,
  type CloudComputerStatus
} from '../../../../../shared/cloud-computer/cloud-computer'
import {
  getEphemeralVmLabel,
  getRecipeDetail,
  type EphemeralVmRecipeOption
} from './run-target-options'

async function startOneClickManagedSignIn(onFallback: () => void): Promise<void> {
  try {
    const result = await window.api.cloudComputer?.startSignIn()
    if (result?.ok) {
      openAppHttpLink(result.url, { destination: 'system' })
      return
    }
    if (result && !result.ok) {
      toast.error(result.error)
    }
  } catch (error) {
    toast.error(error instanceof Error ? error.message : String(error))
  }
  onFallback()
}

/** An account without a plan goes back to the browser to pay; an unread one gets the benefit of the doubt. */
function canStartCloudComputer(status: CloudComputerStatus | null): boolean {
  const unpaid = status?.provider === 'ceruden-cloud' && status.managedAccount?.plan === null
  return status?.key === 'saved' && !unpaid
}

/** The built-in cloud computer in the run-target picker: its text, and what choosing it does. */
export function useCloudComputerChoice(args: {
  recipes: readonly EphemeralVmRecipeOption[]
  selectedRecipe: EphemeralVmRecipeOption | null
  onSelectRecipe: (recipeId: string) => void
  onAddKey: () => void
}): { detail: string; select: () => void; recipeField: { label: string; detail: string } | null } {
  const { recipes, selectedRecipe, onSelectRecipe, onAddKey } = args
  const t = useTranslate()
  const { status } = useCloudComputerStatus(recipes.some(isCloudComputerRecipe))
  const awaitingSignInRef = useRef(false)

  // Auto-select Cloud computer the instant 1-click browser sign-in completes.
  useEffect(() => {
    if (awaitingSignInRef.current && canStartCloudComputer(status)) {
      awaitingSignInRef.current = false
      onSelectRecipe(CLOUD_COMPUTER_RECIPE_ID)
    }
  }, [onSelectRecipe, status])

  const select = useCallback((): void => {
    // An unread status still selects; creating reports what's missing.
    if (!status || canStartCloudComputer(status)) {
      onSelectRecipe(CLOUD_COMPUTER_RECIPE_ID)
      return
    }
    if (CLOUD_COMPUTER_PROVIDER_METADATA[status.provider].managed) {
      awaitingSignInRef.current = true
      void startOneClickManagedSignIn(onAddKey)
      return
    }
    onAddKey()
  }, [onAddKey, onSelectRecipe, status])
  const detail = cloudComputerDetail(t, status)
  const recipeField = !selectedRecipe
    ? null
    : isCloudComputerRecipe(selectedRecipe)
      ? { label: cloudComputerName(t), detail }
      : {
          label: `${getEphemeralVmLabel(t)} / ${selectedRecipe.name}`,
          detail: getRecipeDetail(selectedRecipe, t)
        }
  return { detail, select, recipeField }
}
