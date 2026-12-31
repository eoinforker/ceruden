import type {
  AccountDeletionPreviewResult,
  AccountDeletionStartArgs,
  AccountDeletionStartResult
} from '../../../shared/ceruden-profiles/account-deletion'
import type {
  CerudenCloudSignInProgress,
  ConnectCurrentCerudenProfileResult,
  CreateCloudLinkedCerudenProfileArgs,
  CreateCloudLinkedCerudenProfileResult,
  CreateLocalCerudenProfileArgs,
  CreateLocalCerudenProfileResult,
  FindCerudenProfileProjectsByPathArgs,
  FindCerudenProfileProjectsByPathResult,
  CerudenProfileAuthStatus,
  CerudenProfileListResult,
  RefreshCurrentCerudenProfileAuthResult,
  SelectCerudenProfileOrgArgs,
  SelectCerudenProfileOrgResult,
  SignOutCurrentCerudenProfileResult,
  SwitchCerudenProfileArgs,
  SwitchCerudenProfileResult,
  TransferCerudenProfileProjectArgs,
  TransferCerudenProfileProjectResult
} from '../../../shared/ceruden-profiles/ceruden-profiles'
import type {
  CerudenCloudConsoleOpenArgs,
  CerudenCloudConsoleOpenResult
} from '../../../shared/ceruden-cloud-console'

export type CerudenProfileApi = {
  /** True when main detected an OS managed policy at birth, before async authStatus resolves. */
  initialManagedDevice?: boolean
  list: () => Promise<CerudenProfileListResult>
  authStatus: () => Promise<CerudenProfileAuthStatus>
  /** Fires when main changed the stored auth status on its own (e.g. a revoked session). */
  onAuthStatusChanged: (callback: () => void) => () => void
  createLocal: (args?: CreateLocalCerudenProfileArgs) => Promise<CreateLocalCerudenProfileResult>
  createCloudLinked: (
    args?: CreateCloudLinkedCerudenProfileArgs
  ) => Promise<CreateCloudLinkedCerudenProfileResult>
  switchProfile: (args: SwitchCerudenProfileArgs) => Promise<SwitchCerudenProfileResult>
  transferProject: (
    args: TransferCerudenProfileProjectArgs
  ) => Promise<TransferCerudenProfileProjectResult>
  findProjectProfiles: (
    args: FindCerudenProfileProjectsByPathArgs
  ) => Promise<FindCerudenProfileProjectsByPathResult>
  connectCurrent: () => Promise<ConnectCurrentCerudenProfileResult>
  signInProgress: () => Promise<CerudenCloudSignInProgress | null>
  onSignInProgressChanged: (
    callback: (progress: CerudenCloudSignInProgress | null) => void
  ) => () => void
  cancelSignIn: () => Promise<void>
  refreshAuth: () => Promise<RefreshCurrentCerudenProfileAuthResult>
  signOutCurrent: () => Promise<SignOutCurrentCerudenProfileResult>
  selectOrg: (args: SelectCerudenProfileOrgArgs) => Promise<SelectCerudenProfileOrgResult>
  /** Opens a web console page in the system browser, signed in when auth issues a ticket. */
  openCloudConsole: (args: CerudenCloudConsoleOpenArgs) => Promise<CerudenCloudConsoleOpenResult>
  accountDeletionPreview: () => Promise<AccountDeletionPreviewResult>
  accountDeletionStart: (args: AccountDeletionStartArgs) => Promise<AccountDeletionStartResult>
}
