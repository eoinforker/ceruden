// Dispatches authenticated bot-share socket requests (both account-free team invites and Cloud shares).
import type { Bot } from '../../../../shared/bot-types'
import type { DeviceScope } from '../../../../shared/remote-runtime/session-graph/runtime-session-contracts'
import type { PersonWorkspaceKey } from '../../../../shared/workspace/identity/person-workspace-key'
import type { TeamInviteSessionInfo } from '../../../../shared/bots/team-invites'
import type { RpcCallerScope } from '../callers/rpc-caller-scope'
import type { DeviceSelfRpcContext, RpcRequest } from '../core'
import type { AuthenticatedMobileSocket } from '../mobile/mobile-socket-wiring'
import type { AuthenticatedBotShare } from './mobile-e2ee-authenticated-device'
import type { BotShareDeviceStore } from './pairing/bot-share-device-store'
import {
  botShareCallerScopeOf,
  botSharePrincipalOf,
  type DevicePrincipal
} from './pairing/device-principal'
import type { TeamInviteStore } from './pairing/team-invite-store'
import { routePeerViewRequest } from '../../../bots/team-share/teammate-peer-view-request'
import { dispatchTeamInviteSocketRequest } from './runtime-rpc-team-invites-helper'

export type BotShareDispatchDevice<TStager> = {
  deviceId: string
  parentDeviceId: string | undefined
  scope: DeviceScope
  principal: DevicePrincipal
  callerScope: RpcCallerScope
  view?: PersonWorkspaceKey
  stager: TStager
  teamInviteSession?: TeamInviteSessionInfo
}

export async function dispatchBotShareSocketRequest<TRequest extends RpcRequest, TStager>(args: {
  request: TRequest
  socket: AuthenticatedMobileSocket
  share: AuthenticatedBotShare
  teamInvites: TeamInviteStore | null
  botShareDevices: BotShareDeviceStore | null
  listBots: () => readonly Bot[]
  replyError: (code: string, message: string) => void
  admit: (request: TRequest, deviceId: string) => { request: TRequest; stager: TStager } | null
  dispatch: (
    request: TRequest,
    device: BotShareDispatchDevice<TStager>,
    paired?: { deviceSelf: DeviceSelfRpcContext }
  ) => Promise<void>
}): Promise<void> {
  const { request, socket, share } = args
  if (share.inviteId) {
    await dispatchTeamInviteSocketRequest({
      store: args.teamInvites,
      socket,
      share,
      botNameOf: (id) => args.listBots().find((bot) => bot.id === id)?.name,
      replyUnauthorized: () => args.replyError('unauthorized', 'Invalid device'),
      admit: (deviceId) => args.admit(request, deviceId),
      dispatch: (req, dev, paired) => args.dispatch(req, dev, paired)
    })
    return
  }
  // A share socket is checked against its own store only, and gets none of a pairing's powers.
  const shareDevice = args.botShareDevices?.resolveAuthenticatedPrincipal(
    socket.device.deviceId,
    share
  )
  if (!shareDevice) {
    args.replyError('unauthorized', 'Invalid device')
    return
  }
  const callerScope = botShareCallerScopeOf(shareDevice, socket.clientCapabilities)
  const route = routePeerViewRequest(
    request,
    { scope: callerScope, deviceId: shareDevice.deviceId, view: socket.device.teammateView },
    args.listBots()
  )
  if (route.kind === 'refused') {
    args.replyError('forbidden', 'unknown_tab_list_person')
    return
  }
  if (route.kind === 'quiet') {
    return
  }
  const viewed = route.kind === 'view' ? route : null
  const deviceId = viewed?.deviceId ?? shareDevice.deviceId
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: routePeerViewRequest returns a request of the same shape as TRequest.
  const routedRequest = (viewed?.request ?? request) as TRequest
  const admitted = args.admit(routedRequest, deviceId)
  if (!admitted) {
    return
  }
  await args.dispatch(admitted.request, {
    deviceId,
    parentDeviceId: shareDevice.parentDeviceId,
    scope: shareDevice.scope,
    principal: botSharePrincipalOf(shareDevice),
    callerScope: viewed?.callerScope ?? callerScope,
    stager: admitted.stager,
    ...(viewed ? { view: viewed.view } : {})
  })
}
