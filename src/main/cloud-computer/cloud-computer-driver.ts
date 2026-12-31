import { app } from 'electron'
import {
  DEFAULT_CLOUD_COMPUTER_PROVIDER,
  isCloudComputerProvider,
  type CloudComputerProvider
} from '../../shared/cloud-computer/cloud-computer'
import type {
  EnvironmentRecipeDriver,
  RecipeStepArgs
} from '../environment-providers/environment-recipe-driver'
import { trustHostKey } from '../ssh/host-keys/ssh-host-key-store'
import { boatAccount } from './boat-account'
import { BoatApiClient } from './boat-api-client'
import { BoatRecipeDriver } from './boat-recipe-driver'
import { readUserData } from './boat-recipe-values'
import {
  CerudenCloudApiClient,
  DEFAULT_CERUDEN_CLOUD_BASE_URL,
  parseCerudenCloudCredential
} from './ceruden-cloud-api-client'
import type { CloudComputerAccount } from './cloud-computer-account'
import {
  createAccountLedger,
  ensureCloudComputerSshKey,
  readCloudComputerPreferences
} from './cloud-computer-files'
import { readGitHubToken } from './cloud-computer-github-sign-in'
import { cloudflareSandboxAccount } from './cloudflare-sandbox-account'
import {
  CloudflareSandboxApiClient,
  DEFAULT_CLOUDFLARE_SANDBOX_URL,
  parseCloudflareSandboxCredential
} from './cloudflare-sandbox-api-client'
import { CloudflareSandboxRecipeDriver } from './cloudflare-sandbox-recipe-driver'
import { exeAccount } from './exe-account'
import { ExeApiClient } from './exe-api-client'
import { ExeRecipeDriver } from './exe-recipe-driver'
import { instaboxAccount } from './instabox-account'
import { InstaboxApiClient } from './instabox-api-client'
import { InstaboxRecipeDriver } from './instabox-recipe-driver'
import { readProviderKey } from './provider-key-store'

/** CERUDEN_BOAT_API_URL points development builds at a stand-in server; an installed app would leak the key. */
export function boatClient(key: string): BoatApiClient {
  const base = app.isPackaged ? undefined : process.env.CERUDEN_BOAT_API_URL
  return new BoatApiClient(key, base ? { base } : {})
}

export function instaboxClient(key: string): InstaboxApiClient {
  const base = app.isPackaged ? undefined : process.env.CERUDEN_INSTABOX_API_URL
  return new InstaboxApiClient(key, base ? { base } : {})
}

export function exeClient(token: string): ExeApiClient {
  const endpoint = app.isPackaged ? undefined : process.env.CERUDEN_EXE_API_URL
  return new ExeApiClient(token, endpoint ? { endpoint } : {})
}

export function cloudflareSandboxClient(rawKey: string): CloudflareSandboxApiClient | null {
  const fallback =
    (!app.isPackaged && process.env.CERUDEN_CLOUDFLARE_SANDBOX_URL) ||
    DEFAULT_CLOUDFLARE_SANDBOX_URL
  const parsed = parseCloudflareSandboxCredential(rawKey, fallback)
  return parsed ? new CloudflareSandboxApiClient(parsed) : null
}

export function cerudenCloudClient(rawKey: string): CerudenCloudApiClient | null {
  const fallback =
    (!app.isPackaged && process.env.CERUDEN_CLOUD_URL) || DEFAULT_CERUDEN_CLOUD_BASE_URL
  const parsed = parseCerudenCloudCredential(rawKey, fallback)
  return parsed ? new CerudenCloudApiClient(parsed) : null
}

export function createCloudComputerAccount(
  provider: CloudComputerProvider,
  key: string
): CloudComputerAccount | null {
  switch (provider) {
    case 'ceruden-cloud': {
      const client = cerudenCloudClient(key)
      return client ? boatAccount(client.computers, 'ceruden-cloud') : null
    }
    case 'boat':
      return boatAccount(boatClient(key))
    case 'instabox':
      return instaboxAccount(instaboxClient(key))
    case 'exe':
      return exeAccount(exeClient(key))
    case 'cloudflare': {
      const client = cloudflareSandboxClient(key)
      return client ? cloudflareSandboxAccount(client) : null
    }
  }
}

export async function verifyCloudComputerProviderKey(
  provider: CloudComputerProvider,
  key: string
): Promise<boolean> {
  switch (provider) {
    case 'ceruden-cloud': {
      const client = cerudenCloudClient(key)
      if (!client) {
        return false
      }
      await client.me()
      return true
    }
    case 'boat':
      await boatClient(key).accountId()
      return true
    case 'instabox':
      await instaboxClient(key).accountId()
      return true
    case 'exe':
      await exeClient(key).accountId()
      return true
    case 'cloudflare': {
      const client = cloudflareSandboxClient(key)
      if (!client) {
        return false
      }
      await client.accountId()
      return true
    }
  }
}

function providerOfResult(
  recipeResult: RecipeStepArgs<'runSuspend'>['recipeResult'] | undefined,
  fallback: CloudComputerProvider
): CloudComputerProvider {
  const raw = readUserData(recipeResult, 'provider')
  if (isCloudComputerProvider(raw)) {
    return raw
  }
  // Legacy records created before multi-provider support belong to Boat if they have a sandboxId.
  return readUserData(recipeResult, 'sandboxId') ? DEFAULT_CLOUD_COMPUTER_PROVIDER : fallback
}

export function createCloudComputerDriver(
  repoPath: string,
  userDataPath: string
): EnvironmentRecipeDriver {
  const preferences = () => readCloudComputerPreferences(userDataPath)
  const sshKey = () => ensureCloudComputerSshKey(userDataPath)
  const accounts = createAccountLedger(userDataPath)
  const drivers: Record<CloudComputerProvider, EnvironmentRecipeDriver> = {
    'ceruden-cloud': new BoatRecipeDriver(repoPath, {
      provider: 'ceruden-cloud',
      client: async () => {
        const key = await readProviderKey('ceruden-cloud')
        return (key && cerudenCloudClient(key)?.computers) || null
      },
      preferences,
      sshKey,
      gitHubToken: readGitHubToken,
      accounts,
      trustHostKey: (query) => trustHostKey(query)
    }),
    boat: new BoatRecipeDriver(repoPath, {
      client: async () => {
        const key = await readProviderKey('boat')
        return key ? boatClient(key) : null
      },
      preferences,
      sshKey,
      gitHubToken: readGitHubToken,
      accounts,
      trustHostKey: (query) => trustHostKey(query)
    }),
    instabox: new InstaboxRecipeDriver(repoPath, {
      client: async () => {
        const key = await readProviderKey('instabox')
        return key ? instaboxClient(key) : null
      },
      preferences,
      sshKey,
      gitHubToken: readGitHubToken,
      accounts
    }),
    exe: new ExeRecipeDriver(repoPath, {
      client: async () => {
        const key = await readProviderKey('exe')
        return key ? exeClient(key) : null
      },
      preferences,
      sshKey,
      gitHubToken: readGitHubToken,
      accounts,
      trustHostKey: (query) => trustHostKey(query)
    }),
    cloudflare: new CloudflareSandboxRecipeDriver(repoPath, {
      client: async () => {
        const key = await readProviderKey('cloudflare')
        return key ? cloudflareSandboxClient(key) : null
      },
      preferences,
      sshKey,
      gitHubToken: readGitHubToken,
      accounts
    })
  }

  return {
    runCreate: async (args) => {
      const prefs = await preferences()
      return drivers[prefs.provider].runCreate(args)
    },
    runSuspend: async (args) => {
      const prefs = await preferences()
      return drivers[providerOfResult(args.recipeResult, prefs.provider)].runSuspend(args)
    },
    runResume: async (args) => {
      const prefs = await preferences()
      return drivers[providerOfResult(args.recipeResult, prefs.provider)].runResume(args)
    },
    runDestroy: async (args) => {
      const prefs = await preferences()
      return drivers[providerOfResult(args.recipeResult, prefs.provider)].runDestroy(args)
    }
  }
}
