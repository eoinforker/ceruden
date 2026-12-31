import AsyncStorage from '@react-native-async-storage/async-storage'
import { useSyncExternalStore } from 'react'
import { isTailscaleEndpoint } from '../../../../src/shared/remote-runtime/remote-runtime-tailscale-hint'
import { hostDirectEndpoints, type HostProfile } from '../../host-catalog/host-profile'
import { isUnreachableFromPhone } from './undialable-direct-endpoint'
import type { MobileConnectionPath } from './stable-logical-rpc-client'

/** How this phone reaches a computer: by itself, or only the one way its owner picked. */
export type HostRoute = 'automatic' | MobileConnectionPath
export type HostRouteChoice = { route: MobileConnectionPath; endpoint: string | null }

type HostRouteSource = Pick<
  HostProfile,
  'endpoint' | 'endpoints' | 'directEndpointOrigin' | 'relay'
>

export const HOST_ROUTES_KEY = 'ceruden:hostRoutes:v1'

const isPinnedRoute = (value: unknown): value is MobileConnectionPath =>
  value === 'lan' || value === 'tailscale' || value === 'relay'

export function decodeHostRoutes(raw: string | null): ReadonlyMap<string, HostRoute> {
  let parsed: unknown = null
  try {
    parsed = raw ? JSON.parse(raw) : null
  } catch {
    return new Map()
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    return new Map()
  }
  return new Map(
    Object.entries(parsed).flatMap(([hostId, route]): [string, HostRoute][] =>
      isPinnedRoute(route) ? [[hostId, route]] : []
    )
  )
}

/** With a relay the connection skips these addresses, so they are no way to pick. */
function dialableEndpoints(host: HostRouteSource): string[] {
  return hostDirectEndpoints(host).filter(
    (endpoint) => !host.relay || !isUnreachableFromPhone(endpoint)
  )
}

/** The ways this phone knows, in the order Automatic tries them. */
export function hostRouteChoices(host: HostRouteSource): HostRouteChoice[] {
  const direct = dialableEndpoints(host)
  const lan = direct.find((endpoint) => !isTailscaleEndpoint(endpoint))
  const tailscale = direct.find(isTailscaleEndpoint)
  const choices: HostRouteChoice[] = []
  if (lan) {
    choices.push({ route: 'lan', endpoint: lan })
  }
  if (tailscale) {
    choices.push({ route: 'tailscale', endpoint: tailscale })
  }
  if (host.relay) {
    choices.push({ route: 'relay', endpoint: null })
  }
  return choices
}

/** A pick outlives its address (a re-pair can drop Tailscale), so one with nothing to dial reads as Automatic. */
export function usableHostRoute(host: HostRouteSource, route: HostRoute): HostRoute {
  return hostRouteChoices(host).some((choice) => choice.route === route) ? route : 'automatic'
}

/** The computer with only the picked way left to dial. */
export function pinHostToRoute(host: HostProfile, route: HostRoute): HostProfile {
  if (route !== 'lan' && route !== 'tailscale') {
    return host
  }
  const endpoints = dialableEndpoints(host).filter(
    (endpoint) => isTailscaleEndpoint(endpoint) === (route === 'tailscale')
  )
  const [endpoint] = endpoints
  if (endpoint === undefined) {
    return host
  }
  const { relay: _relay, ...direct } = host
  return { ...direct, endpoint, endpoints }
}

let routes: ReadonlyMap<string, HostRoute> = new Map()
let loaded: Promise<void> | null = null
let writeChain: Promise<void> = Promise.resolve()
const listeners = new Set<() => void>()

function publish(next: ReadonlyMap<string, HostRoute>): void {
  routes = next
  for (const listener of listeners) {
    listener()
  }
}

function load(): Promise<void> {
  loaded ??= AsyncStorage.getItem(HOST_ROUTES_KEY).then(
    // A pick made while this read ran wins over it.
    (raw) => publish(new Map([...decodeHostRoutes(raw), ...routes])),
    () => undefined
  )
  return loaded
}

export async function readHostRoute(hostId: string): Promise<HostRoute> {
  await load()
  return routes.get(hostId) ?? 'automatic'
}

/** Takes effect at once; a failed save leaves it for this run only. */
export async function setHostRoute(hostId: string, route: HostRoute): Promise<void> {
  await load()
  const next = new Map(routes)
  if (route === 'automatic') {
    next.delete(hostId)
  } else {
    next.set(hostId, route)
  }
  publish(next)
  writeChain = writeChain.then(() =>
    AsyncStorage.setItem(HOST_ROUTES_KEY, JSON.stringify(Object.fromEntries(routes))).catch(
      () => undefined
    )
  )
  await writeChain
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  void load()
  return () => {
    listeners.delete(listener)
  }
}

export function useHostRoute(hostId: string): HostRoute {
  const read = (): HostRoute => routes.get(hostId) ?? 'automatic'
  return useSyncExternalStore(subscribe, read, read)
}
