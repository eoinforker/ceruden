import { join } from 'node:path'
import { getProfileUserDataPath } from '../ceruden-profiles/profile-storage-paths'

/** `<userData>/mcp-servers`; the host's MCP list is `.ceruden/bot-tools.json` inside, as in a bot's home. */
export const mcpHostListFolder = (): string => join(getProfileUserDataPath(), 'mcp-servers')
