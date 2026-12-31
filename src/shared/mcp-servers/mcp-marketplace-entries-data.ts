// Verified first-party MCP marketplace entries for databases, cloud, and monitoring.
import type { McpServerCatalogEntry } from './mcp-registry-types'

export const MCP_MARKETPLACE_DATA_ENTRIES: readonly McpServerCatalogEntry[] = [
  {
    id: 'prisma',
    name: 'Prisma',
    line: 'Manage Prisma Postgres databases, backups and schemas',
    url: 'https://mcp.prisma.io/mcp',
    signIn: 'browser',
    category: 'database',
    verified: 'official',
    docsUrl: 'https://www.prisma.io/docs/ai/tools/mcp-server',
    keywords: ['postgres', 'orm', 'sql', 'migrations']
  },
  {
    id: 'planetscale',
    name: 'PlanetScale',
    line: 'Inspect databases, branches and query insights',
    url: 'https://mcp.pscale.dev/mcp',
    signIn: 'browser',
    category: 'database',
    verified: 'official',
    docsUrl: 'https://planetscale.com/docs/mcp-server',
    keywords: ['mysql', 'postgres', 'vitess', 'sql', 'branches']
  },
  {
    id: 'upstash',
    name: 'Upstash',
    line: 'Manage serverless Redis databases and backups',
    url: 'https://mcp.upstash.com/mcp',
    signIn: 'browser',
    category: 'database',
    verified: 'official',
    docsUrl: 'https://upstash.com/docs/agent-resources/mcp',
    keywords: ['redis', 'cache', 'kv', 'serverless']
  },
  {
    id: 'convex',
    name: 'Convex',
    line: 'Search Convex docs, functions and backend guides',
    url: 'https://mcp.convex.dev/mcp',
    signIn: 'browser',
    category: 'database',
    verified: 'official',
    docsUrl: 'https://docs.convex.dev/ai/convex-mcp-server',
    keywords: ['backend', 'realtime', 'reactive', 'typescript']
  },
  {
    id: 'mongodb',
    name: 'MongoDB',
    line: 'Query collections, indexes and MongoDB Atlas clusters',
    command: {
      command: 'npx',
      args: ['-y', 'mongodb-mcp-server'],
      envKeys: ['MDB_MCP_CONNECTION_STRING']
    },
    signIn: 'none',
    category: 'database',
    verified: 'official',
    docsUrl: 'https://github.com/mongodb-js/mongodb-mcp-server',
    keywords: ['nosql', 'atlas', 'documents', 'mongo']
  },
  {
    id: 'redis',
    name: 'Redis',
    line: 'Read and manage keys, streams, hashes and vector indexes',
    command: { command: 'uvx', args: ['redis-mcp-server'] },
    signIn: 'none',
    category: 'database',
    verified: 'official',
    docsUrl: 'https://github.com/redis/mcp-redis',
    keywords: ['cache', 'kv', 'streams', 'pub-sub']
  },
  {
    id: 'clickhouse',
    name: 'ClickHouse',
    line: 'Run read-only analytical SQL queries on ClickHouse',
    command: {
      command: 'uvx',
      args: ['mcp-clickhouse'],
      envKeys: ['CLICKHOUSE_HOST', 'CLICKHOUSE_USER', 'CLICKHOUSE_PASSWORD']
    },
    signIn: 'none',
    category: 'database',
    verified: 'official',
    docsUrl: 'https://github.com/ClickHouse/mcp-clickhouse',
    keywords: ['olap', 'analytics', 'sql', 'columnar']
  },
  {
    id: 'digitalocean',
    name: 'DigitalOcean',
    line: 'Manage droplets, apps, databases and cloud resources',
    url: 'https://mcp.digitalocean.com/mcp',
    signIn: 'browser',
    category: 'cloud',
    verified: 'official',
    docsUrl: 'https://docs.digitalocean.com/reference/mcp/configure-mcp/',
    keywords: ['droplets', 'app platform', 'hosting', 'infra']
  },
  {
    id: 'railway',
    name: 'Railway',
    line: 'Deploy services, inspect logs and manage environments',
    url: 'https://mcp.railway.com/',
    signIn: 'browser',
    category: 'cloud',
    verified: 'official',
    docsUrl: 'https://docs.railway.com/',
    keywords: ['deploy', 'paas', 'containers', 'hosting']
  },
  {
    id: 'fly',
    name: 'Fly.io',
    line: 'Inspect Fly apps, machines and regional deployments',
    url: 'https://mcp.fly.io',
    signIn: 'browser',
    category: 'cloud',
    verified: 'official',
    docsUrl: 'https://fly.io/docs/',
    keywords: ['machines', 'edge', 'containers', 'deploy']
  },
  {
    id: 'render',
    name: 'Render',
    line: 'Manage Render web services, Postgres and deploy logs',
    url: 'https://mcp.render.com/mcp',
    signIn: 'none',
    headers: [{ key: 'Authorization', value: 'Bearer ' }],
    category: 'cloud',
    verified: 'official',
    docsUrl: 'https://render.com/docs/mcp-server',
    keywords: ['paas', 'hosting', 'deploy', 'logs']
  },
  {
    id: 'kubernetes',
    name: 'Kubernetes',
    line: 'Inspect pods, logs, namespaces and cluster resources',
    command: { command: 'npx', args: ['-y', 'kubernetes-mcp-server'] },
    signIn: 'none',
    category: 'cloud',
    verified: 'community',
    docsUrl: 'https://github.com/containers/kubernetes-mcp-server',
    keywords: ['k8s', 'pods', 'helm', 'containers', 'openshift']
  },
  {
    id: 'aws-docs',
    name: 'AWS Documentation',
    line: 'Search and read official AWS service documentation',
    command: { command: 'uvx', args: ['awslabs.aws-documentation-mcp-server'] },
    signIn: 'none',
    category: 'cloud',
    verified: 'official',
    docsUrl: 'https://awslabs.github.io/mcp/',
    keywords: ['amazon', 'aws', 's3', 'lambda', 'iam', 'docs']
  },
  {
    id: 'grafana',
    name: 'Grafana',
    line: 'Query dashboards, Prometheus metrics, Loki logs and alerts',
    url: 'https://mcp.grafana.com/mcp',
    signIn: 'browser',
    category: 'monitoring',
    verified: 'official',
    docsUrl: 'https://grafana.com/docs/grafana/latest/developer-resources/mcp/',
    keywords: ['prometheus', 'loki', 'dashboards', 'observability']
  },
  {
    id: 'honeycomb',
    name: 'Honeycomb',
    line: 'Explore traces, SLOs, triggers and telemetry datasets',
    url: 'https://mcp.honeycomb.io/mcp',
    signIn: 'browser',
    category: 'monitoring',
    verified: 'official',
    docsUrl: 'https://docs.honeycomb.io/integrations/mcp',
    keywords: ['tracing', 'otel', 'observability', 'slo']
  },
  {
    id: 'launchdarkly',
    name: 'LaunchDarkly',
    line: 'Inspect and manage feature flags and environments',
    url: 'https://mcp.launchdarkly.com/mcp',
    signIn: 'browser',
    category: 'monitoring',
    verified: 'official',
    docsUrl: 'https://github.com/launchdarkly/mcp-server',
    keywords: ['feature flags', 'rollouts', 'experiments']
  }
]
