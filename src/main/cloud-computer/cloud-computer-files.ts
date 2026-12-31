// What Ceruden keeps beside its other settings for cloud computers: the choices and the SSH key.
import { mkdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { loadSsh2 } from '../ssh/authentication/ssh2-module-load'
import { stageCredentialFile } from '../credentials/credential-file-io'
import { hasBoatKey } from './boat-key-store'
import {
  CERUDEN_CLOUD_OPEN,
  parseCloudComputerPreferences,
  type CloudComputerPreferences
} from '../../shared/cloud-computer/cloud-computer'

const DIRECTORY = 'cloud-computer'

export async function readCloudComputerPreferences(
  userDataPath: string
): Promise<Required<CloudComputerPreferences>> {
  const text = await readTextIfPresent(join(userDataPath, DIRECTORY, 'preferences.json'))
  if (text === null) {
    // Someone who only ever saved a Boat key keeps Boat.
    const starting = CERUDEN_CLOUD_OPEN ? 'ceruden-cloud' : 'instabox'
    return parseCloudComputerPreferences({ provider: (await hasBoatKey()) ? 'boat' : starting })
  }
  try {
    return parseCloudComputerPreferences(JSON.parse(text))
  } catch {
    return parseCloudComputerPreferences(null)
  }
}

export async function writeCloudComputerPreferences(
  userDataPath: string,
  preferences: CloudComputerPreferences
): Promise<void> {
  await stageCredentialFile(
    join(userDataPath, DIRECTORY, 'preferences.json'),
    JSON.stringify(preferences),
    { durable: true, createDirectory: true }
  )
}

export type CloudComputerSshKey = { privateKeyPath: string; publicKey: string }

let pending: Promise<CloudComputerSshKey> | null = null

/** One key per install, made on first use; Boat gets only its public half. */
export function ensureCloudComputerSshKey(userDataPath: string): Promise<CloudComputerSshKey> {
  pending ??= readOrCreateSshKey(userDataPath).finally(() => {
    pending = null
  })
  return pending
}

async function readOrCreateSshKey(userDataPath: string): Promise<CloudComputerSshKey> {
  const { utils: sshUtils } = loadSsh2()
  const directory = join(userDataPath, DIRECTORY)
  const privateKeyPath = join(directory, 'id_ed25519')
  const saved = await readTextIfPresent(privateKeyPath)
  const parsed = saved === null ? null : sshUtils.parseKey(saved)
  if (parsed && !(parsed instanceof Error)) {
    const [key] = [parsed].flat()
    return {
      privateKeyPath,
      publicKey: `${key.type} ${key.getPublicSSH().toString('base64')} ceruden`
    }
  }
  const pair = sshUtils.generateKeyPairSync('ed25519', { comment: 'ceruden' })
  await mkdir(directory, { recursive: true })
  await stageCredentialFile(privateKeyPath, pair.private, { durable: true, createDirectory: true })
  return { privateKeyPath, publicKey: pair.public }
}

/** Tells this install's computers from another one's on the same Boat account. */
export function installIdOf(sshKey: CloudComputerSshKey): string {
  return createHash('sha256').update(sshKey.publicKey).digest('hex').slice(0, 16)
}

export type AccountLedger = {
  remember: (instanceId: string, accountId: string | null) => Promise<void>
  read: (instanceId: string) => Promise<string | null>
  forget: (instanceId: string) => Promise<void>
}

let ledgerWrites: Promise<unknown> = Promise.resolve()

export function createAccountLedger(userDataPath: string): AccountLedger {
  const path = join(userDataPath, DIRECTORY, 'accounts.json')
  const read = async (): Promise<Record<string, unknown>> => {
    try {
      const parsed: unknown = JSON.parse((await readTextIfPresent(path)) ?? '{}')
      return parsed && typeof parsed === 'object' ? { ...parsed } : {}
    } catch {
      return {}
    }
  }
  // One write at a time, or two creates at once would drop each other's line.
  const change = (instanceId: string, accountId: string | undefined): Promise<void> => {
    const write = ledgerWrites.then(async () => {
      const ledger = await read()
      if (ledger[instanceId] === accountId) {
        return
      }
      ledger[instanceId] = accountId
      await stageCredentialFile(path, JSON.stringify(ledger), {
        durable: true,
        createDirectory: true
      })
    })
    ledgerWrites = write.catch(() => undefined)
    return write
  }
  return {
    remember: (instanceId, accountId) => change(instanceId, accountId ?? undefined),
    forget: (instanceId) => change(instanceId, undefined),
    read: async (instanceId) => {
      const accountId = (await read())[instanceId]
      return typeof accountId === 'string' ? accountId : null
    }
  }
}

async function readTextIfPresent(path: string): Promise<string | null> {
  try {
    return await readFile(path, 'utf8')
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') {
      return null
    }
    throw error
  }
}
