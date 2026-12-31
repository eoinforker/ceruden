import { defineMethod, defineStreamingMethod, type RpcContext } from '../core'
import { rpcCallerOperationKey } from '../callers/rpc-caller-identity'
import type { CerudenServerSignIn } from '../../../ceruden-profiles/ceruden-server-sign-in'
import { resolveCerudenServerSignIn } from '../../../ceruden-profiles/ceruden-server-sign-in-slot'
import {
  CerudenAccountSelectOrgParams,
  CerudenAccountSignInCompleteParams,
  CerudenAccountSignInFlowParams,
  CerudenAccountSignInStartParams,
  CerudenAccountSignInWaitParams,
  CerudenAccountUnsubscribeParams
} from '../../../../shared/rpc-contract/ceruden-account-params'

// Per-process counter: same-millisecond subscriptions must not evict each other's cleanup.
let subscriptionSeq = 0

async function server(): Promise<CerudenServerSignIn> {
  const installed = await resolveCerudenServerSignIn()
  if (!installed) {
    throw new Error('Signing in to Ceruden is not available on this host. Update Ceruden on it.')
  }
  return installed
}

function flowOwner({ caller }: Pick<RpcContext, 'caller'>): string {
  if (!caller) {
    throw new Error('This client cannot sign this host in.')
  }
  return rpcCallerOperationKey(caller)
}

// `workspace`: anyone who can run commands here could run the sign-in in a terminal anyway.
export const CERUDEN_ACCOUNT_METHODS = [
  defineMethod({
    name: 'cerudenAccount.status',
    permission: 'workspace',
    share: 'not-shared',
    params: null,
    handler: async () => (await server()).status()
  }),
  defineMethod({
    name: 'cerudenAccount.signIn.start',
    permission: 'workspace',
    share: 'not-shared',
    params: CerudenAccountSignInStartParams,
    handler: async ({ switchAccount, approveInBrowser }, ctx) =>
      (await server()).startSignIn(flowOwner(ctx), switchAccount ? 'switch-account' : 'sign-in', {
        approveInBrowser
      })
  }),
  defineMethod({
    name: 'cerudenAccount.signIn.wait',
    permission: 'workspace',
    share: 'not-shared',
    params: CerudenAccountSignInWaitParams,
    handler: async ({ flowId, afterRevision }, ctx) =>
      (await server()).waitSignIn(flowOwner(ctx), flowId, afterRevision, ctx.signal)
  }),
  defineMethod({
    name: 'cerudenAccount.signIn.complete',
    permission: 'workspace',
    share: 'not-shared',
    params: CerudenAccountSignInCompleteParams,
    handler: async ({ flowId, code, state, redirectUri }, ctx) =>
      (await server()).completeSignIn(flowOwner(ctx), flowId, { code, state, redirectUri })
  }),
  defineMethod({
    name: 'cerudenAccount.signIn.cancel',
    permission: 'workspace',
    share: 'not-shared',
    params: CerudenAccountSignInFlowParams,
    handler: async ({ flowId }, ctx) => (await server()).cancelSignIn(flowOwner(ctx), flowId)
  }),
  defineMethod({
    name: 'cerudenAccount.selectOrg',
    permission: 'workspace',
    share: 'not-shared',
    params: CerudenAccountSelectOrgParams,
    handler: async ({ orgId }) => (await server()).selectOrg(orgId)
  }),
  defineMethod({
    name: 'cerudenAccount.signOut',
    permission: 'workspace',
    share: 'not-shared',
    params: null,
    handler: async () => (await server()).signOut()
  }),
  defineStreamingMethod({
    name: 'cerudenAccount.subscribe',
    permission: 'workspace',
    share: 'not-shared',
    params: null,
    handler: async (_params, { runtime, connectionId }, emit) => {
      const account = await server()
      await new Promise<void>((resolve) => {
        const unsubscribe = account.onChanged((status) => emit({ type: 'status', status }))
        const subscriptionId = `ceruden-account-${connectionId ?? 'inproc'}-${++subscriptionSeq}`
        runtime.registerSubscriptionCleanup(
          subscriptionId,
          () => {
            unsubscribe()
            emit({ type: 'end' })
            resolve()
          },
          connectionId
        )
        emit({ type: 'ready', subscriptionId, status: account.status() })
      })
    }
  }),
  defineMethod({
    name: 'cerudenAccount.unsubscribe',
    permission: 'workspace',
    share: 'not-shared',
    params: CerudenAccountUnsubscribeParams,
    handler: async ({ subscriptionId }, { runtime }) => {
      runtime.cleanupSubscription(subscriptionId)
      return { unsubscribed: true }
    }
  })
]
