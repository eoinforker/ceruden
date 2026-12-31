import { app } from 'electron'
import { join } from 'node:path'
import { BrowserRoutePartitionBindingStore } from './browser-route-partition-binding-store'
import { BINDING_FILE_NAME } from './browser-route-partition-files'

const PARTITION_DATA_DIRECTORY_NAME = 'Partitions'
let bindingFilePathOverride: string | null = null
let activeCerudenProfileId: string | null = null

export function configureBrowserRoutePartitionBindingsForCerudenProfile(options: {
  cerudenProfileId: string
  profileDirectory: string
}): void {
  bindingFilePathOverride = join(options.profileDirectory, BINDING_FILE_NAME)
  activeCerudenProfileId = options.cerudenProfileId
}

export function activeBrowserRoutePartitionCerudenProfileId(): string | null {
  return activeCerudenProfileId
}

export function routePartitionDataRoot(): string {
  return join(app.getPath('userData'), PARTITION_DATA_DIRECTORY_NAME)
}

export function currentBrowserRoutePartitionBindingFilePath(): string {
  return bindingFilePathOverride ?? join(app.getPath('userData'), BINDING_FILE_NAME)
}

export function currentBrowserRoutePartitionBindingStore(options?: {
  isPartitionRetained?: (partition: string) => boolean
}): BrowserRoutePartitionBindingStore {
  return new BrowserRoutePartitionBindingStore({
    filePath: currentBrowserRoutePartitionBindingFilePath(),
    partitionDataRoot: routePartitionDataRoot(),
    isPartitionRetained: options?.isPartitionRetained
  })
}
