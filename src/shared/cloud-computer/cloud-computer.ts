import type { EphemeralVmFailure } from '../remote-runtime/ephemeral-vm-recipes/ephemeral-vm-failure-copy'
import type { SecretAtRestProtection } from '../secure-storage/secret-at-rest-protection'
import type { CerudenVmRecipe } from '../workspace-setup/ceruden-yaml-hook-types'
import {
  CERUDEN_CLOUD_OPEN,
  CLOUD_COMPUTER_PROVIDER_METADATA,
  CLOUD_COMPUTER_PROVIDERS,
  DEFAULT_CLOUD_COMPUTER_PROVIDER,
  selectableCloudComputerProviders,
  cloudComputerSpecFor,
  isCloudComputerProvider,
  type CloudComputerProvider,
  type CloudComputerProviderMetadata,
  type CloudComputerSizeSpec
} from './cloud-computer-providers'

export {
  CLOUD_COMPUTER_PROVIDER_METADATA,
  CLOUD_COMPUTER_PROVIDERS,
  DEFAULT_CLOUD_COMPUTER_PROVIDER,
  CERUDEN_CLOUD_OPEN,
  selectableCloudComputerProviders,
  cloudComputerSpecFor,
  isCloudComputerProvider,
  type CloudComputerProvider,
  type CloudComputerProviderMetadata,
  type CloudComputerSizeSpec
}

/** Reserved: repo and plugin recipes can't take this id, because it creates cloud computers on the user's selected provider. */
export const CLOUD_COMPUTER_RECIPE_ID = 'ceruden-cloud-computer'

const BUILT_IN_STEP = 'ceruden:cloud-computer'

export const CLOUD_COMPUTER_RECIPE: CerudenVmRecipe = {
  id: CLOUD_COMPUTER_RECIPE_ID,
  name: 'Cloud computer',
  create: BUILT_IN_STEP,
  suspend: BUILT_IN_STEP,
  resume: BUILT_IN_STEP,
  destroy: BUILT_IN_STEP
}

export function isCloudComputerRecipe(recipe: Pick<CerudenVmRecipe, 'id'>): boolean {
  return recipe.id === CLOUD_COMPUTER_RECIPE_ID
}

export const CLOUD_COMPUTER_SIZES = ['small', 'default', 'large', 'xlarge'] as const
export type CloudComputerSize = (typeof CLOUD_COMPUTER_SIZES)[number]

/** Boat's list prices, docs.boat.dev/pricing, December 2026 (kept as default export for existing callers). */
export const CLOUD_COMPUTER_SPECS: Record<CloudComputerSize, CloudComputerSizeSpec> =
  CLOUD_COMPUTER_PROVIDER_METADATA.boat.specs

/** Hours on before a computer stops itself; null leaves it on. */
export const CLOUD_COMPUTER_STOP_HOURS = [2, 8, 24, null] as const
export type CloudComputerStopHours = (typeof CLOUD_COMPUTER_STOP_HOURS)[number]

export type CloudComputerPreferences = {
  provider?: CloudComputerProvider
  size: CloudComputerSize
  stopAfterHours: CloudComputerStopHours
  /** Copies this computer's GitHub login to each new one, so it can pull and push. */
  shareGitHubSignIn: boolean
  /** Copies local MCP server configs and Ceruden skills into each new cloud computer. */
  shareLocalConfig?: boolean
}

export const DEFAULT_CLOUD_COMPUTER_PREFERENCES: Required<CloudComputerPreferences> = {
  provider: DEFAULT_CLOUD_COMPUTER_PROVIDER,
  size: 'default',
  stopAfterHours: 8,
  shareGitHubSignIn: false,
  shareLocalConfig: true
}

export type CloudComputerProviderKeyStatus = {
  key: 'none' | 'saved' | 'unreadable'
  /** Last four characters, so the user can tell which key is saved. */
  keyHint: string | null
  /** Plaintext where the system has no keyring to seal it with. */
  keyProtection: SecretAtRestProtection | null
}

export const CERUDEN_CLOUD_PLANS = ['cloud', 'pro', 'team'] as const
export type CerudenCloudPlan = (typeof CERUDEN_CLOUD_PLANS)[number]

export type CerudenCloudAccountSummary = {
  userId: string
  handle: string
  /** Null until they subscribe. */
  plan: CerudenCloudPlan | null
  /** Hours count at the medium size. */
  usedHours: number
  includedHours: number
  /** Bought on top of the plan, and kept until used. */
  extraHours: number
  canBuyHours: boolean
  renewsAt: number | null
  on: number
  maxOn: number
  canSubscribe: boolean
  seats: number
  /** Who pays, when it is someone else: this person is on their team. */
  teamOf: string | null
  /** The share of the paid month still to come. A change partway is charged for that much. */
  periodLeft: number
  plans: CerudenCloudPlanOffer[]
}

/** `dollars`, `hours` and `maxOn` are for one seat. */
export type CerudenCloudPlanOffer = {
  id: CerudenCloudPlan
  dollars: number
  hours: number
  maxOn: number
}

/** Plans this account can move up to from the app. Moving down is done by cancelling and picking again. */
export function biggerCloudPlans({
  plan,
  plans,
  teamOf
}: CerudenCloudAccountSummary): CerudenCloudPlanOffer[] {
  const rank = (id: CerudenCloudPlan): number => CERUDEN_CLOUD_PLANS.indexOf(id)
  return plan && teamOf === null ? plans.filter(({ id }) => rank(id) > rank(plan)) : []
}

export type CerudenCloudTeam = {
  seats: number
  people: { githubId: string; handle: string; hasJoined: boolean; usedHours: number }[]
}

export type CerudenCloudAccountChange =
  | { kind: 'plan'; plan: CerudenCloudPlan; seats: number }
  | { kind: 'addPerson'; handle: string }
  | { kind: 'removePerson'; githubId: string }
  | { kind: 'leaveTeam' }

export type CerudenCloudChangeResult = { ok: true } | { ok: false; error: string }

export type CloudComputerStatus = Required<CloudComputerPreferences> &
  CloudComputerProviderKeyStatus & {
    providers?: Record<CloudComputerProvider, CloudComputerProviderKeyStatus>
    managedAccount?: CerudenCloudAccountSummary | null
  }

export type CloudComputerState =
  | 'starting'
  | 'on'
  | 'stopping'
  | 'asleep'
  | 'failed'
  | 'deleting'
  /** The provider has nothing for this record: already deleted, or on another account. */
  | 'gone'
  /** The provider couldn't be asked. */
  | 'unknown'

export type CloudComputer = {
  provider?: CloudComputerProvider
  /** Provider's machine/sandbox id; null when only this install's record is left. */
  machineId: string | null
  /** This install's record; null for a computer nothing here is using. */
  runtimeId: string | null
  workspaceId: string | null
  name: string | null
  state: CloudComputerState
  size: CloudComputerSize | null
  awakeSince: number | null
  sleepsAt: number | null
  filesKeptUntil: number | null
  /** This calendar month, from the provider when reported. */
  monthDollars: number | null
  /** Live HTTPS preview URL when the provider exposes managed previews. */
  previewUrl?: string | null
  /** Started by Ceruden somewhere else on the same provider account. */
  fromElsewhere: boolean
  failure: EphemeralVmFailure | null
}

export type CloudComputerList = { computers: CloudComputer[]; failure: EphemeralVmFailure | null }

export type CloudComputerActionResult = { ok: true } | ({ ok: false } & EphemeralVmFailure)

export type CloudComputerKeyResult = { ok: true } | { ok: false; error: string; errorCode?: string }

export type CloudComputerUrlResult = { ok: true; url: string } | { ok: false; error: string }

export function parseCloudComputerPreferences(value: unknown): Required<CloudComputerPreferences> {
  const raw: {
    provider?: unknown
    size?: unknown
    stopAfterHours?: unknown
    shareGitHubSignIn?: unknown
    shareLocalConfig?: unknown
  } = value && typeof value === 'object' ? value : {}
  return {
    provider: isCloudComputerProvider(raw.provider)
      ? raw.provider
      : DEFAULT_CLOUD_COMPUTER_PREFERENCES.provider,
    size:
      CLOUD_COMPUTER_SIZES.find((size) => size === raw.size) ??
      DEFAULT_CLOUD_COMPUTER_PREFERENCES.size,
    stopAfterHours:
      raw.stopAfterHours === null
        ? null
        : (CLOUD_COMPUTER_STOP_HOURS.find((hours) => hours === raw.stopAfterHours) ??
          DEFAULT_CLOUD_COMPUTER_PREFERENCES.stopAfterHours),
    shareGitHubSignIn: raw.shareGitHubSignIn === true,
    shareLocalConfig: raw.shareLocalConfig !== false
  }
}
