import { stripCredentialsFromMessage } from '../../git/remotes/git-remote-error'
import type { CerudenVmRecipe } from '../../workspace-setup/ceruden-yaml-hook-types'

export function getProvisionedRootRecipeRepoUrl(
  checkoutMode: CerudenVmRecipe['checkoutMode'],
  remoteUrl: string | undefined
): string | undefined {
  if (checkoutMode !== 'provisioned-root' || !remoteUrl) {
    return undefined
  }
  return stripCredentialsFromMessage(remoteUrl)
}
