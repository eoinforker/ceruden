import type { CerudenVmRecipe } from '../../shared/workspace-setup/ceruden-yaml-hook-types'
import { isCloudComputerRecipe } from '../../shared/cloud-computer/cloud-computer'
import { createCloudComputerDriver } from '../cloud-computer/cloud-computer-driver'
import { ShellRecipeDriver } from './shell-recipe-driver'

/** The recipe-shaped lifecycle that runtime records are built from. */
export type EnvironmentRecipeDriver = Pick<
  ShellRecipeDriver,
  'runCreate' | 'runSuspend' | 'runResume' | 'runDestroy'
>

export type RecipeStepArgs<K extends keyof EnvironmentRecipeDriver> = Parameters<
  EnvironmentRecipeDriver[K]
>[0]

export function recipeDriverFor(
  recipe: CerudenVmRecipe,
  repoPath: string,
  userDataPath: string
): EnvironmentRecipeDriver {
  return isCloudComputerRecipe(recipe)
    ? createCloudComputerDriver(repoPath, userDataPath)
    : new ShellRecipeDriver(recipe, repoPath)
}
