import { describe, expect, it } from 'vitest'
import type { HostProfile } from '../../host-catalog/host-profile'
import { decodeHostRoutes, pinHostToRoute, usableHostRoute } from './host-route'

const LAN = 'ws://192.168.1.10:6768'
const TAILSCALE = 'ws://100.101.102.103:6768'
const host: HostProfile = {
  id: 'h1',
  name: 'Studio',
  endpoint: LAN,
  endpoints: [TAILSCALE, LAN],
  deviceToken: 'token',
  publicKeyB64: 'key',
  lastConnected: 0,
  relay: {
    v: 1,
    directorUrl: 'https://director.example',
    cellUrl: 'https://cell.example',
    relayHostId: 'abcdefghijklmnop',
    assignmentEpoch: 1,
    e2eeFraming: 2
  }
}

describe('host route', () => {
  it('leaves nothing else to dial once a direct way is picked', () => {
    for (const [route, only] of [
      ['lan', LAN],
      ['tailscale', TAILSCALE]
    ] as const) {
      const pinned = pinHostToRoute(host, route)
      expect(pinned).toMatchObject({ endpoint: only, endpoints: [only], deviceToken: 'token' })
      expect(pinned.relay).toBeUndefined()
    }
  })

  it('goes back to Automatic when the picked way is gone, rather than stranding the computer', () => {
    const { relay: _relay, ...paired } = host
    const lanOnly = { ...paired, endpoints: [LAN] }
    expect(usableHostRoute(lanOnly, 'tailscale')).toBe('automatic')
    expect(usableHostRoute(lanOnly, 'relay')).toBe('automatic')
    expect(usableHostRoute(host, 'relay')).toBe('relay')
  })

  it('never strands a computer on an address only it can reach', () => {
    const loopback = 'ws://127.0.0.1:6768'
    const relayed = { ...host, endpoint: loopback, endpoints: [loopback] }
    expect(usableHostRoute(relayed, 'lan')).toBe('automatic')
    expect(pinHostToRoute(relayed, 'lan').relay).toBeDefined()
  })

  it('reads damaged storage as no picks', () => {
    expect(decodeHostRoutes('{')).toEqual(new Map())
    expect(decodeHostRoutes('{"h1":"tailscale","h2":"tunnel"}')).toEqual(
      new Map([['h1', 'tailscale']])
    )
  })
})
