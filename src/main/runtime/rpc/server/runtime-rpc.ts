// Why: the single security boundary for the bundled CLI — auth-token enforcement, metadata publication, transport orchestration.
import { RuntimeRpcMobilePairing } from './runtime-rpc-mobile-pairing'
import { publishHostDescriptor } from '../../hosts/platform-probe/host-descriptor'
import type { CerudenRuntimeRpcServerOptions } from './runtime-rpc-pairing-types'
import { peerViewEnded } from '../../../bots/team-share/teammate-peer-view-request'
import { onTeamSharingSwitched } from '../../../bots/team-share/team-sharing-switch'
import {
  CERUDEND_IDLE_STOP_CLOSE_CODE,
  CERUDEND_STOPPING_CLOSE_CODE,
  CERUDEND_STOPPING_CLOSE_REASON,
  CERUDEND_IDLE_STOP_CLOSE_REASON
} from '../../../../shared/remote-runtime/cerudend-lifecycle/cerudend-idle-stop-signal'

import {
  cleanupRevokedTeamInviteDevices,
  mintTeamInviteLink,
  type BotTeamInviteHost
} from './runtime-rpc-team-invites-helper'
import type { BotTeamInvitesCreateParams } from '../../../../shared/rpc-contract/bots-team-invites-params'
import type {
  TeamInviteCreateResult,
  TeamInviteListResult,
  TeamInviteMemberSummary,
  TeamInviteSummary
} from '../../../../shared/bots/team-invites'

export type RuntimeRpcClientActivity = {
  openConnections: number
  requestsInFlight: number
  lastRequestAt: number
}

export class CerudenRuntimeRpcServer extends RuntimeRpcMobilePairing implements BotTeamInviteHost {
  private readonly stopFollowingSharing: () => void

  constructor(options: CerudenRuntimeRpcServerOptions) {
    super(options)
    // Its share device store owns teammates' devices; the share list and connector reach them here.
    this.runtime.botShareDevices = this
    this.runtime.botTeamInvites = this
    // A teammate's view of another's workspace ends with that share, as the owner's view does.
    this.runtime.onBotsWritten(() => {
      const bots = this.runtime.bots.list()
      this.mobileSocketWiring?.closeSockets((socket) => peerViewEnded(socket.device, bots))
    })
    // Cloud sharing off: close Cloud share sockets; account-free team invites stay independent.
    this.stopFollowingSharing = onTeamSharingSwitched((on) => {
      if (on) {
        void this.phoneCredentialOutbox.drain()
      } else {
        this.phoneCredentialOutbox.stop()
        this.mobileSocketWiring?.closeSockets(
          (socket) =>
            (socket.device.botShare !== undefined &&
              socket.device.botShare.inviteId === undefined) ||
            socket.device.teammateView !== undefined
        )
      }
    })
  }

  async createTeamInvite(params: BotTeamInvitesCreateParams): Promise<TeamInviteCreateResult> {
    const store = this.teamInvites
    if (!store) {
      throw new Error('team_invite_pairing_unavailable')
    }
    return await mintTeamInviteLink(
      {
        store,
        botNameOf: (botId) => this.runtime.bots.list().find((b) => b.id === botId)?.name ?? null,
        getWebSocketEndpoint: this.getWebSocketEndpoint,
        getNetworkExposureBindHost: () => this.getNetworkExposureBindHost(),
        ensureNetworkExposure: () => this.ensureNetworkExposure(),
        getE2EEPublicKey: () => this.getE2EEPublicKey(),
        webClientRoot: this.webClientRoot,
        getRelayProvider: () => this.mobileRelayPairingProvider,
        queueRelayDeviceRevoke: (binding) => this.queueRelayDeviceRevoke(binding),
        notifyRelayDemandChanged: () => this.mobileRelayPairingProvider?.onDemandStateChanged?.()
      },
      params
    )
  }

  listTeamInvites(botId: string): TeamInviteListResult {
    return this.teamInvites?.listForBot(botId) ?? { invites: [], members: [] }
  }

  async revokeTeamInvite(
    botId: string,
    inviteId: string
  ): Promise<{ invite: TeamInviteSummary | null }> {
    const store = this.teamInvites
    if (!store) {
      return { invite: null }
    }
    const revoked = await store.revokeInvite(botId, inviteId)
    cleanupRevokedTeamInviteDevices(
      this.teamInviteRevokeDeps(),
      revoked.revokedDeviceIds,
      revoked.revokedRelayBindings
    )
    return { invite: revoked.invite }
  }

  async revokeTeamInviteMember(
    botId: string,
    memberId: string
  ): Promise<{ member: TeamInviteMemberSummary | null }> {
    const store = this.teamInvites
    if (!store) {
      return { member: null }
    }
    const revoked = await store.revokeMember(botId, memberId)
    cleanupRevokedTeamInviteDevices(
      this.teamInviteRevokeDeps(),
      revoked.revokedDeviceId ? [revoked.revokedDeviceId] : [],
      revoked.revokedRelayBinding ? [revoked.revokedRelayBinding] : []
    )
    return { member: revoked.member }
  }

  async revokeBotTeamInvites(botId: string): Promise<void> {
    const store = this.teamInvites
    if (!store) {
      return
    }
    const revoked = await store.revokeBot(botId)
    cleanupRevokedTeamInviteDevices(
      this.teamInviteRevokeDeps(),
      revoked.revokedDeviceIds,
      revoked.revokedRelayBindings
    )
  }

  private teamInviteRevokeDeps() {
    return {
      terminateDeviceConnections: (deviceId: string) => {
        this.mobileSocketWiring?.terminateDeviceConnections(deviceId)
      },
      queueRelayDeviceRevoke: (
        binding: Parameters<CerudenRuntimeRpcServer['queueRelayDeviceRevoke']>[0]
      ) => this.queueRelayDeviceRevoke(binding),
      forgetClientNavigationState: (deviceId: string) => {
        this.runtime.forgetClientNavigationState(deviceId)
      },
      notifyRelayDemandChanged: () => this.mobileRelayPairingProvider?.onDemandStateChanged?.()
    }
  }

  /** Each bot's teammates with a share device on it: who already accepted its share. */
  reachedAccounts(): ReadonlyMap<string, ReadonlySet<string>> {
    const reached = new Map<string, Set<string>>()
    for (const device of this.getBotShareDevices()?.list() ?? []) {
      const accounts = reached.get(device.botId) ?? new Set<string>()
      reached.set(device.botId, accounts.add(device.accountId))
    }
    return reached
  }

  /** Why: test-only seam — runs one ownership check instead of waiting out the poll interval. */
  checkRuntimeMetadataOwnership(): Promise<void> {
    return this.metadataOwnershipWatch?.check() ?? Promise.resolve()
  }

  /** What a host's idle exit reads to know whether any client is still using this server. */
  readClientActivity(): RuntimeRpcClientActivity {
    return {
      // Passive watchers (keep-awake on a WSL host) must not hold the server and its distro up.
      openConnections: this.mobileSocketWiring?.idleBlockingConnectionCount ?? 0,
      requestsInFlight: this.clientRequestsInFlight,
      lastRequestAt: this.lastClientRequestAt
    }
  }

  /** Opens a committed update candidate to clients and lets them discover it. */
  openCommittedAdmission(): void {
    if (this.candidateFenced) {
      this.candidateFenced = false
      this.writeMetadata()
      this.watchMetadataOwnership()
    }
  }

  /** Refuses every later message undispatched; 4410 promises nothing unanswered ran, else 1012. */
  fenceForIdleStop(): void {
    this.idleStopFenced = true
    const clean = this.clientRequestsInFlight === 0
    this.mobileSocketWiring?.closeAllConnections(
      clean ? CERUDEND_IDLE_STOP_CLOSE_CODE : CERUDEND_STOPPING_CLOSE_CODE,
      clean ? CERUDEND_IDLE_STOP_CLOSE_REASON : CERUDEND_STOPPING_CLOSE_REASON
    )
  }

  async stop(): Promise<void> {
    this.stopFollowingSharing()
    // Fence new exposure and await pending rebind before snapshotting transports, or late wide listeners can leak into cleared arrays.
    this.stopping = true
    const pendingExposure = this.networkExposurePromise
    if (pendingExposure) {
      await pendingExposure.catch(() => {
        // Failed widening already logged/recovered; await only its transport-array mutations.
      })
    }
    const transports = this.activeTransports
    this.activeTransports = []
    this.transports = []
    this.metadataOwnershipWatch?.stop()
    this.metadataOwnershipWatch = null
    this.phoneCredentialOutbox.stop()
    if (this.hostDescriptor) {
      publishHostDescriptor(this.runtime.getRuntimeId(), null)
    }
    this.mobileSocketWiring?.dispose()
    this.mobileSocketWiring = null
    this.detachPairedServerRows?.()
    this.detachPairedServerRows = null
    this.detachRelayHostsChanges?.()
    this.detachRelayHostsChanges = null
    this.detachWebSocketWiring = null
    const stopResults = await Promise.allSettled(
      transports.map(async (transport) => transport.stop())
    )
    // Relay input is fenced before quit; direct auth may still update lastSeen while transports close.
    this.deviceRegistry?.flushPendingLastSeen()
    // Direct sockets have closed; relay sockets may still close later, so close() also records who is attached.
    this.clientConnectionLog?.close()
    this.clientConnectionLog = null
    const failedStop = stopResults.find((result) => result.status === 'rejected')
    if (failedStop?.status === 'rejected') {
      throw failedStop.reason
    }
    // Shared userData may describe another live runtime; do not erase its metadata.
  }
}
