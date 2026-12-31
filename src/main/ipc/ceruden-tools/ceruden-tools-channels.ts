// Clean-room MIT IPC channel definitions for Ceruden desktop tools.

export const CERUDEN_TOOLS_IPC_CHANNELS = [
  'ceruden-tools:tailscale:getStatus',
  'ceruden-tools:tailscale:start',
  'ceruden-tools:tailscale:stop',
  'ceruden-tools:shoulder:listSessions',
  'ceruden-tools:shoulder:createSession',
  'ceruden-tools:shoulder:revokeSession',
  'ceruden-tools:shoulder:getAuditLog',
  'ceruden-tools:design:runAudit',
  'ceruden-tools:runners:listCatalog',
  'ceruden-tools:runners:probe',
  'ceruden-tools:runners:generateColabNotebook',
  'ceruden-tools:runners:renderModelsYaml',
  'ceruden-tools:hygiene:runAudit',
  'ceruden-tools:hygiene:exportSarif',
  'ceruden-tools:studio:readSource',
  'ceruden-tools:studio:writeSource',
  'ceruden-tools:studio:saveDesignRules',
  'ceruden-tools:canvas:promoteToVite',
  'ceruden-tools:cloud:getStatus',
  'ceruden-tools:cloud:createSandbox',
  'ceruden-tools:cloud:stopSandbox'
] as const

export type CerudenToolsIpcChannel = (typeof CERUDEN_TOOLS_IPC_CHANNELS)[number]
