import AsyncStorage from '@react-native-async-storage/async-storage'
import type { DeviceStore } from '../../device-store/device-store-contract'
import type { DeviceStoreTable } from '../../device-store/device-store-seal'
import {
  DEVICE_STORE_MAX_VALUE_LENGTH,
  decodeDeviceStoreValue,
  encodeDeviceStoreValue
} from '../../device-store/device-store-value-codec'
import {
  readPageDeviceStore,
  type PageDeviceStore
} from '../../mobile-web-shell/bridge/page-storage/page-device-store'
import type { TriageStorageAdapter } from './thread-triage-types'

const MAX_STORE_KEY_LENGTH = 512

export type DeviceStoreTriageAdapterOptions =
  | Readonly<{
      store: Pick<DeviceStore, 'read' | 'write'>
      hostId: string
      table?: DeviceStoreTable
    }>
  | Readonly<{
      store: Pick<PageDeviceStore, 'read' | 'write'>
      hostId?: undefined
      table?: DeviceStoreTable
    }>

const isValidKey = (key: string): boolean => key.length > 0 && key.length <= MAX_STORE_KEY_LENGTH

/** Wraps `DeviceStore` or `PageDeviceStore` with base64 gzip encoding for thread triage persistence. */
export function createDeviceStoreTriageAdapter(
  options: DeviceStoreTriageAdapterOptions
): TriageStorageAdapter {
  const table: DeviceStoreTable = options.table ?? 'draft'
  return {
    getItem: async (key) => {
      if (!isValidKey(key)) {
        return null
      }
      const result =
        options.hostId === undefined
          ? await options.store.read(table, [key])
          : await options.store.read(options.hostId, table, [key])
      const raw = result.status === 'ok' ? result.values[0] : null
      const decoded = typeof raw === 'string' ? decodeDeviceStoreValue(raw) : undefined
      return typeof decoded === 'string' ? decoded : null
    },
    setItem: async (key, value) => {
      if (!isValidKey(key)) {
        throw new RangeError('Triage storage key must be 1..512 characters')
      }
      const encoded = encodeDeviceStoreValue(value)
      if (encoded.length > DEVICE_STORE_MAX_VALUE_LENGTH) {
        throw new RangeError('Triage payload exceeds device store size limit')
      }
      const ops = [{ key, value: encoded }] as const
      const result =
        options.hostId === undefined
          ? await options.store.write(table, ops)
          : await options.store.write(options.hostId, table, ops)
      if (!result.written) {
        throw new Error(`Device store write refused: ${result.refusal}`)
      }
    }
  }
}

const ASYNC_FALLBACK: TriageStorageAdapter = {
  getItem: (key) => AsyncStorage.getItem(key),
  setItem: (key, value) => AsyncStorage.setItem(key, value)
}

/** Uses the host-scoped `PageDeviceStore` when granted; falls back to `AsyncStorage` on multi-host Home. */
export function createDefaultTriageStorage(
  table: DeviceStoreTable = 'draft'
): TriageStorageAdapter {
  const resolve = (): TriageStorageAdapter => {
    const pageStore = readPageDeviceStore()
    return pageStore?.available()
      ? createDeviceStoreTriageAdapter({ store: pageStore, table })
      : ASYNC_FALLBACK
  }
  return {
    getItem: (key) => resolve().getItem(key),
    setItem: (key, value) => resolve().setItem(key, value)
  }
}
