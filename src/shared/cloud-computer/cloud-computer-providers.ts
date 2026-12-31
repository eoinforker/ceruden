import type { CloudComputerSize } from './cloud-computer'

export const CLOUD_COMPUTER_PROVIDERS = [
  'ceruden-cloud',
  'instabox',
  'boat',
  'exe',
  'cloudflare'
] as const
export type CloudComputerProvider = (typeof CLOUD_COMPUTER_PROVIDERS)[number]

/** Legacy preferences without an explicit provider default to Boat for backward compatibility. */
export const DEFAULT_CLOUD_COMPUTER_PROVIDER: CloudComputerProvider = 'boat'

/** Turn on once the service takes payments; it adds the choice and starts new installs on it. */
export const CERUDEN_CLOUD_OPEN: boolean = false

/** Anyone already set to Ceruden Cloud can still see and change it. */
export function selectableCloudComputerProviders(
  current: CloudComputerProvider
): CloudComputerProvider[] {
  return CLOUD_COMPUTER_PROVIDERS.filter(
    (id) => CERUDEN_CLOUD_OPEN || id !== 'ceruden-cloud' || id === current
  )
}

export type CloudComputerSizeSpec = {
  vcpu: number
  memoryGB: number
  dollarsPerHour: string
  minimumPlan: number
}

export type CloudComputerProviderMetadata = {
  id: CloudComputerProvider
  label: string
  shortLabel: string
  /** True when Ceruden handles hosting, billing, and 1-click sign-in directly (no API keys). */
  managed?: boolean
  hasFreeTier: boolean
  freeBadge?: string
  keyLabel: string
  keyPlaceholder: string
  dashboardUrl: string
  dashboardButtonLabel: string
  costSummary: string
  setupTitle: string
  setupDescription: string
  pasteDescription: string
  /** Only these sizes, where the provider doesn't offer all of them. */
  sizes?: readonly CloudComputerSize[]
  /** The provider decides when a computer sleeps, so our own timer has no effect. */
  hasOwnSleepRules?: boolean
  /** Sizes and approximate hourly rates for this provider. */
  specs: Record<CloudComputerSize, CloudComputerSizeSpec>
}

export const CLOUD_COMPUTER_PROVIDER_METADATA: Record<
  CloudComputerProvider,
  CloudComputerProviderMetadata
> = {
  'ceruden-cloud': {
    id: 'ceruden-cloud',
    label: 'Ceruden Cloud',
    shortLabel: 'Ceruden Cloud',
    managed: true,
    hasOwnSleepRules: true,
    hasFreeTier: false,
    sizes: ['small', 'default', 'large'],
    keyLabel: 'Ceruden Cloud session',
    keyPlaceholder: 'cer_… (or https://cloud.ceruden.com|cer_…)',
    dashboardUrl: 'https://cloud.ceruden.com',
    dashboardButtonLabel: 'Sign in with GitHub',
    costSummary:
      'We run the computer for you. It sleeps half an hour after your agents finish, and wakes when you open the workspace. Cloud is $15 a month for up to 200 working hours, and Pro is $39 for 600. A small computer uses half, and a large one double.',
    setupTitle: 'Sign in to Ceruden Cloud',
    setupDescription:
      'Sign in with GitHub and pick a plan in your browser. Ceruden opens again when you’ve paid. There’s never an extra charge.',
    pasteDescription:
      'Prefer pasting a token from a self-hosted control plane? Paste `cer_…` or `https://your-host|cer_…` below.',
    specs: {
      small: { vcpu: 2, memoryGB: 4, dollarsPerHour: '0.03', minimumPlan: 12 },
      default: { vcpu: 4, memoryGB: 8, dollarsPerHour: '0.06', minimumPlan: 12 },
      large: { vcpu: 8, memoryGB: 16, dollarsPerHour: '0.20', minimumPlan: 0 },
      xlarge: { vcpu: 16, memoryGB: 32, dollarsPerHour: '0.40', minimumPlan: 20 }
    }
  },
  instabox: {
    id: 'instabox',
    hasOwnSleepRules: true,
    label: 'InstaBox',
    shortLabel: 'InstaBox',
    hasFreeTier: true,
    freeBadge: 'Free tier',
    keyLabel: 'InstaBox API key',
    keyPlaceholder: 'Paste your InstaBox key (ibk_…)',
    dashboardUrl: 'https://dashboard.instabox.sh/api-keys',
    dashboardButtonLabel: 'Open InstaBox',
    costSummary:
      'Free for one computer with 4 cores and 8 GB. It sleeps after 30 minutes with nothing running, and wakes when you open the workspace. For more or bigger computers, InstaBox’s paid plans start at $20 a month and InstaBox bills you directly.',
    setupTitle: 'Create an API key on InstaBox',
    setupDescription:
      'Sign up for free, open API Keys and create a key that can read, write and delete machines. New accounts add a card first. InstaBox doesn’t charge it.',
    pasteDescription:
      'Ceruden checks the key with InstaBox and seals it in your OS keyring. Nothing starts until you create a workspace.',
    specs: {
      small: { vcpu: 2, memoryGB: 4, dollarsPerHour: '0.017', minimumPlan: 20 },
      default: { vcpu: 4, memoryGB: 8, dollarsPerHour: '0.034', minimumPlan: 0 },
      large: { vcpu: 8, memoryGB: 16, dollarsPerHour: '0.068', minimumPlan: 20 },
      xlarge: { vcpu: 16, memoryGB: 32, dollarsPerHour: '0.136', minimumPlan: 100 }
    }
  },
  boat: {
    id: 'boat',
    label: 'Boat',
    shortLabel: 'Boat',
    hasFreeTier: false,
    keyLabel: 'Boat API key',
    keyPlaceholder: 'Paste your Boat key',
    dashboardUrl: 'https://boat.dev/dashboard?tab=api-keys',
    dashboardButtonLabel: 'Open Boat',
    costSummary:
      'The computers come from Boat, a separate company, and Boat bills you directly. Plans start at $20 a month, which covers about 555 hours of a medium computer. New accounts get a 7-day trial with 25 hours.',
    setupTitle: 'Make a key on Boat',
    setupDescription:
      'Sign up, open API Keys and create one with the “ci” preset. It can only delete computers it started. Pick a long expiry, because keys last 30 days unless you change it.',
    pasteDescription:
      'Ceruden checks the key with Boat and keeps it on this computer. Nothing starts until you create a workspace.',
    specs: {
      small: { vcpu: 2, memoryGB: 4, dollarsPerHour: '0.018', minimumPlan: 20 },
      default: { vcpu: 4, memoryGB: 8, dollarsPerHour: '0.036', minimumPlan: 20 },
      large: { vcpu: 8, memoryGB: 16, dollarsPerHour: '0.072', minimumPlan: 100 },
      xlarge: { vcpu: 16, memoryGB: 32, dollarsPerHour: '0.20', minimumPlan: 250 }
    }
  },
  exe: {
    id: 'exe',
    hasOwnSleepRules: true,
    label: 'exe.dev',
    shortLabel: 'exe.dev',
    hasFreeTier: false,
    keyLabel: 'exe.dev API token',
    keyPlaceholder: 'Paste your exe.dev token (exe1.…)',
    dashboardUrl: 'https://exe.dev/docs/https-api',
    dashboardButtonLabel: 'Open exe.dev',
    costSummary:
      'Personal plans start at $15/month (7-day free trial) with persistent disks and built-in HTTPS. Standalone sandboxes meter at $0.105 per 2 vCPU / 4 GiB hour.',
    setupTitle: 'Generate an exe.dev bearer token',
    setupDescription:
      'Run `ssh exe.dev ssh-key generate-api-key --label=ceruden --cmds=whoami,ls,new,pause,resume,rm,ssh --exp=365d` and paste the `exe1.…` token below.',
    pasteDescription:
      'Ceruden verifies the token via `POST https://exe.dev/exec` (`whoami`) and seals it in your OS keyring.',
    specs: {
      small: { vcpu: 2, memoryGB: 4, dollarsPerHour: '0.105', minimumPlan: 15 },
      default: { vcpu: 4, memoryGB: 8, dollarsPerHour: '0.210', minimumPlan: 15 },
      large: { vcpu: 8, memoryGB: 16, dollarsPerHour: '0.420', minimumPlan: 15 },
      xlarge: { vcpu: 16, memoryGB: 32, dollarsPerHour: '0.840', minimumPlan: 15 }
    }
  },
  cloudflare: {
    id: 'cloudflare',
    label: 'Cloudflare Sandbox',
    shortLabel: 'Cloudflare',
    hasFreeTier: false,
    keyLabel: 'Cloudflare Sandbox URL & token',
    keyPlaceholder: 'https://your-sandbox-worker.workers.dev|your-bearer-token',
    dashboardUrl: 'https://developers.cloudflare.com/sandbox/',
    dashboardButtonLabel: 'Cloudflare Docs',
    costSummary:
      'Runs isolated containers on Cloudflare Workers Paid ($5/month + ~$0.072/vCPU-hr + $0.009/GiB-hr). Best for fast, edge-placed ephemeral agent runs using Ceruden’s Sandbox Worker.',
    setupTitle: 'Deploy Ceruden’s Cloudflare Sandbox Worker',
    setupDescription:
      'Deploy `examples/cloudflare-sandbox-worker` with `wrangler deploy`, set its `SANDBOX_AUTH_TOKEN` secret, then paste `https://<your-worker-url>|<token>` below.',
    pasteDescription:
      'Ceruden checks `/v1/health` on your Worker and seals the credentials in your OS keyring.',
    specs: {
      small: { vcpu: 1, memoryGB: 4, dollarsPerHour: '0.108', minimumPlan: 5 },
      default: { vcpu: 2, memoryGB: 8, dollarsPerHour: '0.216', minimumPlan: 5 },
      large: { vcpu: 4, memoryGB: 12, dollarsPerHour: '0.396', minimumPlan: 5 },
      xlarge: { vcpu: 4, memoryGB: 16, dollarsPerHour: '0.432', minimumPlan: 5 }
    }
  }
}

export function isCloudComputerProvider(value: unknown): value is CloudComputerProvider {
  return (
    typeof value === 'string' && CLOUD_COMPUTER_PROVIDERS.some((candidate) => candidate === value)
  )
}

export function cloudComputerSpecFor(
  provider: CloudComputerProvider,
  size: CloudComputerSize
): CloudComputerSizeSpec {
  return CLOUD_COMPUTER_PROVIDER_METADATA[provider].specs[size]
}
