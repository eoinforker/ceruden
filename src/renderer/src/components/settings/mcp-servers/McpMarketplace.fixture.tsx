import { defineFixture } from '../../../component-fixtures/component-fixture'
import { Dialog, DialogContent } from '@/components/ui/dialog'
import { MCP_SERVER_CATALOG } from '../../../../../shared/mcp-servers/mcp-server-catalog'
import type { McpRegistryServer } from '../../../../../shared/mcp-servers/mcp-registry-types'
import { McpCustomServerStep } from './McpCustomServerStep'
import { McpServersCatalog } from './McpServersCatalog'

const INSTALLED_SERVERS = [
  {
    id: 'linear-0000000001',
    name: 'linear',
    detail: 'https://mcp.linear.app/mcp',
    transport: 'http' as const,
    remote: false,
    signIn: { state: 'signed-in' as const, limited: false },
    agentsOff: [],
    workspaces: { later: true, on: [], off: [] },
    sharedProcess: false
  },
  {
    id: 'playwright-000001',
    name: 'playwright',
    detail: 'npx -y @playwright/mcp',
    transport: 'command' as const,
    remote: false,
    agentsOff: [],
    workspaces: { later: true, on: [], off: [] },
    sharedProcess: false
  }
]

const SAMPLE_REGISTRY_SERVERS: readonly McpRegistryServer[] = [
  {
    name: 'com.figma.mcp/mcp',
    title: 'Figma MCP Server',
    description: 'Brings Figma design context directly into your coding workflow.',
    version: '1.0.3',
    verified: 'official',
    repositoryUrl: 'https://github.com/figma/mcp-server-guide',
    remotes: [{ type: 'streamable-http', url: 'https://mcp.figma.com/mcp' }],
    packages: []
  },
  {
    name: 'io.github.ChromeDevTools/chrome-devtools-mcp',
    title: 'Chrome DevTools MCP',
    description: 'Control and inspect a live Chrome browser from coding agents.',
    version: '1.17.0',
    verified: 'community',
    repositoryUrl: 'https://github.com/ChromeDevTools/chrome-devtools-mcp',
    remotes: [],
    packages: [
      {
        registryType: 'npm',
        identifier: 'chrome-devtools-mcp',
        version: '1.17.0',
        command: 'npx',
        args: ['-y', 'chrome-devtools-mcp@1.17.0'],
        envKeys: []
      }
    ]
  },
  {
    name: 'io.example.community/sql-notes',
    title: 'SQL Notes',
    description: 'Community helper for browsing saved SQL snippets over Streamable HTTP.',
    version: '0.4.2',
    verified: 'community',
    websiteUrl: 'https://example.org/sql-notes',
    remotes: [{ type: 'streamable-http', url: 'https://mcp.example.org/mcp' }],
    packages: []
  }
]

const CURATED_SAMPLE = MCP_SERVER_CATALOG.slice(0, 8).concat(
  MCP_SERVER_CATALOG.filter((entry) =>
    ['figma', 'playwright', 'prisma', 'exa', 'resend', 'grafana'].includes(entry.id)
  )
)

/** Curated MCP marketplace rows alongside Official MCP Registry results (Official/Community + Remote/Local CLI). */
export const curatedAndRegistry = defineFixture({
  width: 880,
  render: () => (
    <div className="settings-view-shell @container bg-background p-4">
      <McpServersCatalog
        view="all"
        query=""
        entries={CURATED_SAMPLE}
        servers={INSTALLED_SERVERS}
        onAdd={() => {}}
        onCustom={() => {}}
        onManage={() => {}}
        onSelectRegistry={() => {}}
        noMatch={null}
        registry={{
          servers: SAMPLE_REGISTRY_SERVERS,
          nextCursor: 'io.example.community/sql-notes:0.4.2',
          loading: false,
          loadingMore: false,
          unsupported: false,
          error: null,
          loadMoreError: null,
          onLoadMore: () => {}
        }}
      />
    </div>
  )
})

/** Dedicated Official MCP Registry tab view showing trust badges, transport pills, and Load more. */
export const registryTab = defineFixture({
  width: 880,
  render: () => (
    <div className="settings-view-shell @container bg-background p-4">
      <McpServersCatalog
        view="registry"
        query="figma"
        entries={CURATED_SAMPLE}
        servers={INSTALLED_SERVERS}
        onAdd={() => {}}
        onCustom={() => {}}
        onManage={() => {}}
        onSelectRegistry={() => {}}
        noMatch={null}
        registry={{
          servers: SAMPLE_REGISTRY_SERVERS,
          nextCursor: 'io.example.community/sql-notes:0.4.2',
          loading: false,
          loadingMore: false,
          unsupported: false,
          error: null,
          loadMoreError: null,
          onLoadMore: () => {}
        }}
      />
    </div>
  )
})

/** Mandatory confirmation warning gate shown before configuring a Local CLI MCP server. */
export const localCliConfirmation = defineFixture({
  width: 520,
  render: () => (
    <Dialog open>
      <DialogContent
        size="flush"
        showCloseButton={false}
        aria-describedby={undefined}
        className="flex max-h-[calc(100vh-4rem)] flex-col overflow-hidden"
      >
        <McpCustomServerStep
          target={{ kind: 'local' }}
          servers={INSTALLED_SERVERS}
          initial={{
            name: 'brave-search',
            command: 'npx',
            args: ['-y', '@brave/brave-search-mcp-server@2.2.0'],
            env: { BRAVE_API_KEY: '' }
          }}
          commandConfirmation={{
            name: 'Brave Search',
            command: 'npx',
            args: ['-y', '@brave/brave-search-mcp-server@2.2.0'],
            envKeys: ['BRAVE_API_KEY'],
            packageSource: {
              registryType: 'npm',
              identifier: '@brave/brave-search-mcp-server',
              version: '2.2.0'
            },
            verified: 'official',
            docsUrl: 'https://github.com/brave/brave-search-mcp-server'
          }}
          onAdded={() => {}}
          onCancel={() => {}}
        />
      </DialogContent>
    </Dialog>
  )
})
