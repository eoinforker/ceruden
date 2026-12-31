import { describe, expect, it, vi } from 'vitest'
import { translate } from '../../i18n/mobile-i18n'
import { hostDirectEndpoints, hostHasTailscaleRoute } from '../../host-catalog/host-profile'
import { getPairingFailureMessage } from '../../pairing/pairing-failure-message'
import { mobileConnectionPathLabel } from './mobile-connection-path-label'
import {
  createDirectEndpointRotator,
  type DirectEndpointRotatorClient
} from './host-direct-endpoint-rotator'
import type { ConnectionState } from './connection-state'
import type { MobileConnectionPath } from './stable-logical-rpc-client'
import type { RpcClient } from '../rpc/rpc-client-contract'

function makeFakeSession(
  endpoint: string,
  endpointBySession: WeakMap<RpcClient, string>
): RpcClient {
  const session: RpcClient = {
    getState: () => 'connecting',
    getReconnectAttempt: () => 0,
    getLastConnectedAt: () => null,
    updateTerminalSubscriptionViewport: () => undefined,
    onStateChange: () => () => undefined,
    sendRequest: async () => ({ id: '0', ok: true, result: null }),
    subscribe: () => () => undefined,
    notifyForeground: () => undefined,
    close: vi.fn()
  }
  endpointBySession.set(session, endpoint)
  return session
}

function makeFakeLogical(
  endpointBySession: WeakMap<RpcClient, string>,
  initialPath: MobileConnectionPath = 'lan'
) {
  let state: ConnectionState = 'connecting'
  let path: MobileConnectionPath = initialPath
  const listeners = new Set<(next: ConnectionState) => void>()
  const migrated: { endpoint: string; path: MobileConnectionPath }[] = []
  const logical: DirectEndpointRotatorClient = {
    getState: () => state,
    getActivePath: () => path,
    onStateChange: (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    migrateTo: vi.fn(async (session: RpcClient, nextPath: MobileConnectionPath) => {
      const endpoint = endpointBySession.get(session) ?? ''
      if (endpoint.includes('unreachable')) {
        throw new Error('dial failed')
      }
      migrated.push({ endpoint, path: nextPath })
      path = nextPath
      state = 'connected'
    })
  }
  return {
    logical,
    migrated,
    emit(next: ConnectionState) {
      state = next
      for (const listener of listeners) {
        listener(next)
      }
    }
  }
}

describe('multi-address mobile pairing and route rotation', () => {
  it('orders Home network LAN endpoints before Tailscale IP and MagicDNS', () => {
    const ordered = hostDirectEndpoints({
      endpoint: 'ws://100.90.12.34:6768',
      endpoints: [
        'ws://100.90.12.34:6768',
        'ws://192.168.1.42:6768',
        'ws://macbook.tail9999.ts.net:6768'
      ]
    })
    expect(ordered).toEqual([
      'ws://192.168.1.42:6768',
      'ws://100.90.12.34:6768',
      'ws://macbook.tail9999.ts.net:6768'
    ])
    expect(
      hostHasTailscaleRoute({
        endpoint: 'ws://192.168.1.42:6768',
        endpoints: ['ws://192.168.1.42:6768', 'ws://macbook.tail9999.ts.net:6768']
      })
    ).toBe(true)
  })

  it('rotates from unreachable LAN to Tailscale on disconnect without re-pairing', async () => {
    const endpointsBySession = new WeakMap<RpcClient, string>()
    const fake = makeFakeLogical(endpointsBySession, 'lan')
    const opened: string[] = []
    const rotator = createDirectEndpointRotator({
      logical: fake.logical,
      endpoints: ['ws://192.168.1.42:6768', 'ws://100.90.12.34:6768'],
      initialEndpoint: 'ws://192.168.1.42:6768',
      openDirect: (endpoint) => {
        opened.push(endpoint)
        return makeFakeSession(endpoint, endpointsBySession)
      },
      isForeground: () => true
    })
    fake.emit('reconnecting')
    await vi.waitFor(() => {
      expect(fake.migrated).toEqual([{ endpoint: 'ws://100.90.12.34:6768', path: 'tailscale' }])
    })
    expect(opened).toEqual(['ws://100.90.12.34:6768'])
    rotator.stop()
  })

  it('upgrades from Tailscale back to Home network on network-change', async () => {
    const endpointsBySession = new WeakMap<RpcClient, string>()
    const fake = makeFakeLogical(endpointsBySession, 'tailscale')
    fake.emit('connected')
    const rotator = createDirectEndpointRotator({
      logical: fake.logical,
      endpoints: ['ws://192.168.1.42:6768', 'ws://100.90.12.34:6768'],
      initialEndpoint: 'ws://100.90.12.34:6768',
      openDirect: (endpoint) => makeFakeSession(endpoint, endpointsBySession),
      isForeground: () => true
    })
    rotator.tryNext('network-change')
    await vi.waitFor(() => {
      expect(fake.migrated).toEqual([{ endpoint: 'ws://192.168.1.42:6768', path: 'lan' }])
    })
    rotator.stop()
  })

  it('shows Home network, Tailscale, and Relay labels and Tailscale-off pairing guidance', () => {
    expect(mobileConnectionPathLabel('lan', translate)).toBe('Home network')
    expect(mobileConnectionPathLabel('tailscale', translate)).toBe('Tailscale')
    expect(mobileConnectionPathLabel('relay', translate)).toBe('Relay')

    const msg = getPairingFailureMessage({
      screen: 'scan',
      error: new Error('timeout'),
      timedOut: true,
      timeoutMs: 25_000,
      offer: {
        endpoint: 'ws://192.168.1.42:6768',
        endpoints: ['ws://192.168.1.42:6768', 'ws://100.90.12.34:6768']
      },
      t: translate
    })
    expect(msg).toContain('Turn on Tailscale on this phone')
  })
})
