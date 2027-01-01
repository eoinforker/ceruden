// The built-in cloud computer: the same create, sleep, wake and delete steps a shell recipe has,
// answered by Boat's API with the user's own key.
import type {
  EphemeralVmRecipeCleanupResult,
  EphemeralVmRecipeContext,
  EphemeralVmRecipeResumeResult,
  EphemeralVmRecipeStartResult
} from '../../shared/remote-runtime/ephemeral-vm-recipes/ephemeral-vm-recipe-runner'
import {
  EphemeralVmFailureError,
  ephemeralVmFailure
} from '../../shared/remote-runtime/ephemeral-vm-recipes/ephemeral-vm-failure-copy'
import type { EphemeralVmRecipeResult } from '../../shared/remote-runtime/ephemeral-vm-recipes/ephemeral-vm-recipes'
import {
  CLOUD_COMPUTER_RECIPE_ID,
  type CloudComputerPreferences
} from '../../shared/cloud-computer/cloud-computer'
import type {
  EnvironmentRecipeDriver,
  RecipeStepArgs
} from '../environment-providers/environment-recipe-driver'
import type { KnownHostsQuery } from '../ssh/host-keys/ssh-known-hosts'
import type { BoatApiClient, BoatSandbox } from './boat-api-client'
import { abortableDelay } from './boat-api-errors'
import { bundleProject, copyProjectToMachine } from './cloud-computer-project-copy'
import {
  folderName,
  logger,
  machineName,
  parseEndpoint,
  parseHostKey,
  projectRootOf,
  readUserData,
  sandboxIdOf,
  startFailure,
  toFailure,
  ttlSecondsOf
} from './boat-recipe-values'
import {
  deleteSandbox,
  getSandbox,
  setSleepTimer,
  START_TTL_SECONDS,
  withinTrialLimit
} from './boat-sandbox-calls'
import { INSTALL_LABEL, INSTANCE_LABEL } from './cloud-computer-account'
import { signInToGitHub } from './cloud-computer-github-sign-in'
import { syncLocalConfigWithLog } from './cloud-computer-local-handoff'
import { installIdOf, type AccountLedger, type CloudComputerSshKey } from './cloud-computer-files'

const SSH_USER = 'user'
const READY_STATES = new Set(['ready', 'idle', 'running'])
const CHANGE_TIMEOUT_MS = 10 * 60_000

export type BoatRecipeDriverDeps = {
  /** Null when no key is saved. */
  client: () => Promise<BoatApiClient | null>
  preferences: () => Promise<CloudComputerPreferences>
  sshKey: () => Promise<CloudComputerSshKey>
  gitHubToken: () => Promise<string | null>
  /** Which Boat account each computer was started on. */
  accounts: AccountLedger
  trustHostKey: (query: KnownHostsQuery) => Promise<unknown>
  pollMs?: number
  provider?: 'boat' | 'ceruden-cloud'
}

export class BoatRecipeDriver implements EnvironmentRecipeDriver {
  constructor(
    private readonly repoPath: string,
    private readonly deps: BoatRecipeDriverDeps
  ) {}

  async runCreate(args: RecipeStepArgs<'runCreate'>): Promise<EphemeralVmRecipeStartResult> {
    const { signal } = args
    const instanceId = args.context?.instanceId ?? crypto.randomUUID()
    const context: EphemeralVmRecipeContext = {
      ...args.context,
      instanceId,
      recipeId: CLOUD_COMPUTER_RECIPE_ID,
      repoPath: this.repoPath
    }
    const log = logger(args.onStderr)
    let client: BoatApiClient | null = null
    let created: BoatSandbox | null = null
    let mayExist = false
    try {
      client = await this.requireClient()
      const accountId = await client.accountId(signal)
      const preferences = await this.deps.preferences()
      const sshKey = await this.deps.sshKey()
      log.write('Packing your project')
      const bundle = await bundleProject(this.repoPath, signal)
      try {
        log.write('Starting a cloud computer')
        await this.deps.accounts.remember(instanceId, accountId)
        const ttlSeconds = ttlSecondsOf(preferences, this.deps.provider)
        mayExist = true
        created = await client.create({
          size: preferences.size,
          // Short until the workspace is ready, so a create cut off by a crash can't run on for days.
          ttlSeconds: Math.min(ttlSeconds ?? START_TTL_SECONDS, START_TTL_SECONDS),
          name: machineName(context),
          labels: { [INSTANCE_LABEL]: instanceId, [INSTALL_LABEL]: installIdOf(sshKey) },
          idempotencyKey: instanceId,
          signal
        })
        await this.waitUntilReady(client, created.id, signal)
        const projectRoot = `/home/${SSH_USER}/${folderName(this.repoPath)}`
        await copyProjectToMachine({
          client,
          sandboxId: created.id,
          bundle,
          projectRoot,
          signal,
          onProgress: (percent) => log.write(`Copying your project: ${percent}%`)
        })
        if (preferences.shareGitHubSignIn) {
          const token = await this.deps.gitHubToken()
          const signedIn = token && (await signInToGitHub(client, created.id, token, signal))
          log.write(signedIn ? 'Signed in to GitHub' : 'Couldn’t sign in to GitHub, continuing')
        }
        if (preferences.shareLocalConfig === true) {
          await syncLocalConfigWithLog(client, created.id, log.write, signal)
        }
        log.write('Connecting')
        const { id } = created
        const result = await this.connect(client, id, sshKey, projectRoot, context, signal)
        if (ttlSeconds !== START_TTL_SECONDS) {
          await setSleepTimer(client, id, ttlSeconds, signal, log.write)
        }
        return { ok: true, context, result, stdout: '', stderr: log.text() }
      } finally {
        await bundle.dispose()
      }
    } catch (error) {
      if (client && mayExist && !(await this.discard(client, instanceId, created))) {
        // Keeps the row, so the user can delete a computer that may still be costing money.
        args.onSpawn?.()
      }
      return startFailure(context, error, log.text())
    }
  }

  async runSuspend(args: RecipeStepArgs<'runSuspend'>): Promise<EphemeralVmRecipeCleanupResult> {
    return this.runStep(args.onStderr, async (log) => {
      const client = await this.requireClient()
      const id = sandboxIdOf(args.recipeResult)
      const sandbox = await getSandbox(client, id, args.signal)
      if (sandbox.state === 'archived') {
        return
      }
      log.write('Saving the disk')
      await client.stop(id, args.signal)
      await this.poll(client, id, args.signal, (current) => {
        const status = current.stop?.status
        if (current.state === 'error' || status === 'failed') {
          throw new Error(
            current.error || `${this.serviceName()} couldn’t save this computer’s disk.`
          )
        }
        return current.state === 'archived'
      })
    })
  }

  async runResume(args: RecipeStepArgs<'runResume'>): Promise<EphemeralVmRecipeResumeResult> {
    const { context, signal } = args
    const log = logger(args.onStderr)
    try {
      const client = await this.requireClient()
      const id = sandboxIdOf(args.recipeResult)
      const projectRoot = projectRootOf(args.recipeResult)
      const ttlSeconds = ttlSecondsOf(await this.deps.preferences(), this.deps.provider)
      const sandbox = await getSandbox(client, id, signal)
      log.write('Waking the cloud computer')
      if (READY_STATES.has(sandbox.state)) {
        await withinTrialLimit(ttlSeconds, (ttl) => client.setTtl(id, ttl, signal))
      } else if (sandbox.state === 'archiving' || sandbox.state === 'archived') {
        await this.poll(client, id, signal, (current) => current.state !== 'archiving')
        await withinTrialLimit(ttlSeconds, (ttl) => client.resume(id, ttl, signal))
      }
      await this.waitUntilReady(client, id, signal)
      log.write('Connecting')
      const sshKey = await this.deps.sshKey()
      const result = await this.connect(client, id, sshKey, projectRoot, context, signal)
      return { ok: true, skipped: false, context, result, stdout: '', stderr: log.text() }
    } catch (error) {
      return { ...startFailure(context, error, log.text()), skipped: false }
    }
  }

  async runDestroy(args: RecipeStepArgs<'runDestroy'>): Promise<EphemeralVmRecipeCleanupResult> {
    return this.runStep(args.onStderr, async () => {
      const client = await this.requireClient()
      const saved = readUserData(args.recipeResult, 'sandboxId')
      const { instanceId } = args.context
      // A create that was cut short left only its label to find it by.
      const ids = saved
        ? [saved]
        : instanceId
          ? (await client.findByLabel(INSTANCE_LABEL, instanceId)).map(({ id }) => id)
          : []
      let deleted = 0
      for (const id of ids) {
        deleted += (await deleteSandbox(client, id, args.signal)) ? 1 : 0
      }
      if (instanceId) {
        const owner = await this.deps.accounts.read(instanceId)
        // "Not found" only means deleted when this key is for the account that started it.
        if (deleted === 0 && owner && (await client.accountId(args.signal)) !== owner) {
          throw new EphemeralVmFailureError(ephemeralVmFailure('cloudComputerOtherAccount'))
        }
        await this.deps.accounts.forget(instanceId)
      }
    })
  }

  private async requireClient(): Promise<BoatApiClient> {
    const client = await this.deps.client()
    if (!client) {
      throw new EphemeralVmFailureError(ephemeralVmFailure('cloudComputerKeyMissing'))
    }
    return client
  }

  private serviceName(): string {
    return this.deps.provider === 'ceruden-cloud' ? 'Ceruden Cloud' : 'Boat'
  }

  /** Address and host key both change on every wake, so each connection asks for them again. */
  private async connect(
    client: BoatApiClient,
    id: string,
    sshKey: CloudComputerSshKey,
    projectRoot: string,
    context: EphemeralVmRecipeContext,
    signal: AbortSignal | undefined
  ): Promise<EphemeralVmRecipeResult> {
    const access = await client.addSshKey(id, sshKey.publicKey, signal)
    const endpoint = parseEndpoint(access.sshEndpoint) ?? {
      host: access.machineIp ?? '',
      port: 22
    }
    const hostKey = parseHostKey(access.hostKey)
    if (!endpoint.host || !hostKey) {
      throw new Error(`${this.serviceName()} didn’t say how to reach this computer.`)
    }
    await this.deps.trustHostKey({ ...endpoint, ...hostKey })
    return {
      schemaVersion: 1,
      connection: {
        type: 'ssh',
        target: {
          label: context.workspaceName?.trim() || 'Cloud computer',
          ...endpoint,
          username: access.sshUser || SSH_USER,
          identityFile: sshKey.privateKeyPath,
          identitiesOnly: true
        },
        projectRoot
      },
      userData: { provider: this.deps.provider ?? 'boat', sandboxId: id }
    }
  }

  private waitUntilReady(
    client: BoatApiClient,
    id: string,
    signal: AbortSignal | undefined
  ): Promise<void> {
    return this.poll(client, id, signal, (sandbox) => {
      if (sandbox.state === 'error' || sandbox.state === 'cancelled') {
        throw new Error(sandbox.error || `${this.serviceName()} couldn’t start this computer.`)
      }
      return READY_STATES.has(sandbox.state)
    })
  }

  private async poll(
    client: BoatApiClient,
    id: string,
    signal: AbortSignal | undefined,
    done: (sandbox: BoatSandbox) => boolean
  ): Promise<void> {
    const deadline = Date.now() + CHANGE_TIMEOUT_MS
    while (!done(await getSandbox(client, id, signal))) {
      if (Date.now() > deadline) {
        throw new EphemeralVmFailureError(ephemeralVmFailure('cloudComputerTimedOut'))
      }
      await abortableDelay(this.deps.pollMs ?? 2000, signal)
    }
  }

  /** Not tied to the user's cancel: a cancelled create must still delete what it started. */
  private async discard(
    client: BoatApiClient,
    instanceId: string,
    created: BoatSandbox | null
  ): Promise<boolean> {
    try {
      const found = created ? [created] : await client.findByLabel(INSTANCE_LABEL, instanceId)
      await Promise.all(found.map(({ id }) => deleteSandbox(client, id)))
      return true
    } catch {
      return false
    }
  }

  private async runStep(
    onStderr: ((chunk: string) => void) | undefined,
    step: (log: ReturnType<typeof logger>) => Promise<void>
  ): Promise<EphemeralVmRecipeCleanupResult> {
    const log = logger(onStderr)
    const base = { skipped: false, stdout: '', signal: null }
    try {
      await step(log)
      return { ...base, ok: true, stderr: log.text(), exitCode: 0 }
    } catch (error) {
      return { ...base, ok: false, stderr: log.text(), exitCode: null, ...toFailure(error) }
    }
  }
}
