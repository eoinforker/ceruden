export {}

declare module 'ceruden' {
  // oxlint-disable-next-line typescript/consistent-type-definitions -- declaration merging needs an interface
  interface PluginRequests {
    'board.read': { input: null; output: { rows: BoardRow[] } }
    'board.show': { input: { terminalId: string | null; workspaceId: string }; output: null }
  }
  type BoardRow = {
    key: string
    title: string
    agent: string
    workspace: string
    workspaceId: string
    terminalId: string | null
    state: 'needs' | 'working' | 'done'
    since: number
  }
}
