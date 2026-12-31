export type SystemReading = {
  cpu: number
  cores: number[]
  model: string
  memoryUsed: number
  memoryTotal: number
  load: number[]
  startedAt: number
  host: string
  system: string
}

declare module 'ceruden' {
  // oxlint-disable-next-line typescript/consistent-type-definitions -- declaration merging needs an interface
  interface PluginRequests {
    'system.read': { input: null; output: SystemReading }
  }
}
