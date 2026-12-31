export type CerudenWorkspaceLayout = {
  path: string
  nestWorkspaces: boolean
}

export function normalizeWorkspaceDirHistory(value: unknown): CerudenWorkspaceLayout[] {
  return Array.isArray(value) ? value.filter(isCerudenWorkspaceLayout) : []
}

function isCerudenWorkspaceLayout(value: unknown): value is CerudenWorkspaceLayout {
  return (
    typeof value === 'object' &&
    value !== null &&
    'path' in value &&
    typeof value.path === 'string' &&
    'nestWorkspaces' in value &&
    typeof value.nestWorkspaces === 'boolean'
  )
}
