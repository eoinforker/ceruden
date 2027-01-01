// Built-in Cloudflare Sandbox cloud computer driver (connects via ceruden-server pairing code).
import {
  CLOUD_COMPUTER_RECIPE_ID,
  type CloudComputerPreferences
} from '../../shared/cloud-computer/cloud-computer'
import {
  EphemeralVmFailureError,
  ephemeralVmFailure
} from '../../shared/remote-runtime/ephemeral-vm-recipes/ephemeral-vm-failure-copy'
import type {
  EphemeralVmRecipeCleanupResult,
  EphemeralVmRecipeContext,
  EphemeralVmRecipeResumeResult,
  EphemeralVmRecipeStartResult
} from '../../shared/remote-runtime/ephemeral-vm-recipes/ephemeral-vm-recipe-runner'
import type { EphemeralVmRecipeResult } from '../../shared/remote-runtime/ephemeral-vm-recipes/ephemeral-vm-recipes'
import type {
  EnvironmentRecipeDriver,
  RecipeStepArgs
} from '../environment-providers/environment-recipe-driver'
import {
  folderName,
  logger,
  machineName,
  projectRootOf,
  readUserData,
  sandboxIdOf,
  startFailure,
  toFailure,
  ttlSecondsOf
} from './boat-recipe-values'
import { INSTALL_LABEL, INSTANCE_LABEL } from './cloud-computer-account'
import { installIdOf, type AccountLedger, type CloudComputerSshKey } from './cloud-computer-files'
import { signInToGitHub } from './cloud-computer-github-sign-in'
import { syncLocalConfigWithLog } from './cloud-computer-local-handoff'
import { bundleProject, copyProjectToMachine } from './cloud-computer-project-copy'
import type {
  CloudflareSandboxApiClient,
  CloudflareSandboxRecord
} from './cloudflare-sandbox-api-client'

export type CloudflareSandboxRecipeDriverDeps = {
  client: () => Promise<CloudflareSandboxApiClient | null>
  preferences: () => Promise<CloudComputerPreferences>
  sshKey: () => Promise<CloudComputerSshKey>
  gitHubToken: () => Promise<string | null>
  accounts: AccountLedger
}

export class CloudflareSandboxRecipeDriver implements EnvironmentRecipeDriver {
  constructor(
    private readonly repoPath: string,
    private readonly deps: CloudflareSandboxRecipeDriverDeps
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
    let client: CloudflareSandboxApiClient | null = null
    let created: CloudflareSandboxRecord | null = null
    let mayExist = false
    const sandboxId = `cf-${instanceId.slice(0, 12)}`
    try {
      client = await this.requireClient()
      const accountId = await client.accountId(signal)
      const preferences = await this.deps.preferences()
      const sshKey = await this.deps.sshKey()
      log.write('Packing your project')
      const bundle = await bundleProject(this.repoPath, signal)
      try {
        log.write('Starting a Cloudflare Sandbox')
        await this.deps.accounts.remember(instanceId, accountId)
        mayExist = true
        created = await client.create({
          id: sandboxId,
          name: machineName(context),
          size: preferences.size,
          labels: { [INSTANCE_LABEL]: instanceId, [INSTALL_LABEL]: installIdOf(sshKey) },
          sleepAfterSeconds: ttlSecondsOf(preferences),
          signal
        })
        const projectRoot = `/workspace/${folderName(this.repoPath)}`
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
        const result = await this.connect(client, created.id, projectRoot, signal)
        return { ok: true, context, result, stdout: '', stderr: log.text() }
      } finally {
        await bundle.dispose()
      }
    } catch (error) {
      if (client && mayExist && !(await this.discard(client, instanceId, created, sandboxId))) {
        // Keeps the row, so the user can delete a sandbox that may still exist.
        args.onSpawn?.()
      }
      return startFailure(context, error, log.text())
    }
  }

  async runSuspend(args: RecipeStepArgs<'runSuspend'>): Promise<EphemeralVmRecipeCleanupResult> {
    return this.runStep(args.onStderr, async (log) => {
      const client = await this.requireClient()
      const id = sandboxIdOf(args.recipeResult)
      log.write('Putting Cloudflare Sandbox to sleep')
      await client.sleep(id, args.signal)
    })
  }

  async runResume(args: RecipeStepArgs<'runResume'>): Promise<EphemeralVmRecipeResumeResult> {
    const { context, signal } = args
    const log = logger(args.onStderr)
    try {
      const client = await this.requireClient()
      const id = sandboxIdOf(args.recipeResult)
      const projectRoot = projectRootOf(args.recipeResult)
      log.write('Waking Cloudflare Sandbox')
      await client.wake(id, signal)
      const result = await this.connect(client, id, projectRoot, signal)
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
      if (saved) {
        await client.remove(saved, args.signal)
      } else if (instanceId) {
        const matches = (await client.list(args.signal)).filter(
          (s) => s.labels?.[INSTANCE_LABEL] === instanceId
        )
        for (const match of matches) {
          await client.remove(match.id, args.signal)
        }
      }
      if (instanceId) {
        await this.deps.accounts.forget(instanceId)
      }
    })
  }

  /** Not tied to the user's cancel: a cancelled create must still delete what it started. */
  private async discard(
    client: CloudflareSandboxApiClient,
    instanceId: string,
    created: CloudflareSandboxRecord | null,
    sandboxId: string
  ): Promise<boolean> {
    try {
      if (created) {
        await client.remove(created.id)
        return true
      }
      await client.remove(sandboxId)
      const matches = (await client.list()).filter(
        (s) => s.id !== sandboxId && s.labels?.[INSTANCE_LABEL] === instanceId
      )
      await Promise.all(matches.map((match) => client.remove(match.id)))
      return true
    } catch {
      return false
    }
  }

  private async connect(
    client: CloudflareSandboxApiClient,
    id: string,
    projectRoot: string,
    signal: AbortSignal | undefined
  ): Promise<EphemeralVmRecipeResult> {
    const conn = await client.connect(id, projectRoot, signal)
    return {
      schemaVersion: 1,
      connection: {
        type: 'ceruden-server',
        pairingCode: conn.pairingCode,
        projectRoot: conn.projectRoot
      },
      userData: { provider: 'cloudflare', sandboxId: id }
    }
  }

  private async requireClient(): Promise<CloudflareSandboxApiClient> {
    const client = await this.deps.client()
    if (!client) {
      throw new EphemeralVmFailureError(ephemeralVmFailure('cloudComputerKeyMissing'))
    }
    return client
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
