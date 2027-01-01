// Built-in exe.dev cloud computer driver (standalone sandboxes via HTTPS POST /exec + native SSH).
import {
  CLOUD_COMPUTER_RECIPE_ID,
  cloudComputerSpecFor,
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
import type { KnownHostsQuery } from '../ssh/host-keys/ssh-known-hosts'
import {
  folderName,
  logger,
  machineName,
  parseHostKey,
  projectRootOf,
  readUserData,
  sandboxIdOf,
  startFailure,
  toFailure
} from './boat-recipe-values'
import { INSTALL_LABEL, INSTANCE_LABEL } from './cloud-computer-account'
import { installIdOf, type AccountLedger, type CloudComputerSshKey } from './cloud-computer-files'
import { signInToGitHub } from './cloud-computer-github-sign-in'
import { syncLocalConfigWithLog } from './cloud-computer-local-handoff'
import { bundleProject, copyProjectToMachine } from './cloud-computer-project-copy'
import { sanitizeExeVmName, shellQuote, type ExeApiClient, type ExeVm } from './exe-api-client'

export type ExeRecipeDriverDeps = {
  client: () => Promise<ExeApiClient | null>
  preferences: () => Promise<CloudComputerPreferences>
  sshKey: () => Promise<CloudComputerSshKey>
  gitHubToken: () => Promise<string | null>
  accounts: AccountLedger
  trustHostKey: (query: KnownHostsQuery) => Promise<unknown>
}

export class ExeRecipeDriver implements EnvironmentRecipeDriver {
  constructor(
    private readonly repoPath: string,
    private readonly deps: ExeRecipeDriverDeps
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
    let client: ExeApiClient | null = null
    let created: ExeVm | null = null
    let mayExist = false
    try {
      client = await this.requireClient()
      const accountId = await client.accountId(signal)
      const preferences = await this.deps.preferences()
      const sshKey = await this.deps.sshKey()
      log.write('Packing your project')
      const bundle = await bundleProject(this.repoPath, signal)
      try {
        log.write('Starting an exe.dev cloud computer')
        await this.deps.accounts.remember(instanceId, accountId)
        const spec = cloudComputerSpecFor('exe', preferences.size)
        mayExist = true
        created = await client.create({
          name: sanitizeExeVmName(machineName(context), instanceId),
          vcpus: spec.vcpu,
          memoryGB: spec.memoryGB,
          tags: [`${INSTANCE_LABEL}:${instanceId}`, `${INSTALL_LABEL}:${installIdOf(sshKey)}`],
          signal
        })
        const projectRoot = `/home/exedev/${folderName(this.repoPath)}`
        await copyProjectToMachine({
          client,
          sandboxId: created.name,
          bundle,
          projectRoot,
          signal,
          onProgress: (percent) => log.write(`Copying your project: ${percent}%`)
        })
        if (preferences.shareGitHubSignIn) {
          const token = await this.deps.gitHubToken()
          const signedIn = token && (await signInToGitHub(client, created.name, token, signal))
          log.write(signedIn ? 'Signed in to GitHub' : 'Couldn’t sign in to GitHub, continuing')
        }
        if (preferences.shareLocalConfig === true) {
          await syncLocalConfigWithLog(client, created.name, log.write, signal)
        }
        log.write('Connecting')
        const result = await this.connect(client, created, sshKey, projectRoot, context, signal)
        return { ok: true, context, result, stdout: '', stderr: log.text() }
      } finally {
        await bundle.dispose()
      }
    } catch (error) {
      if (client && mayExist && !(await this.discard(client, instanceId, created))) {
        // Keeps the row, so the user can delete a computer that may still exist.
        args.onSpawn?.()
      }
      return startFailure(context, error, log.text())
    }
  }

  async runSuspend(args: RecipeStepArgs<'runSuspend'>): Promise<EphemeralVmRecipeCleanupResult> {
    return this.runStep(args.onStderr, async (log) => {
      const client = await this.requireClient()
      const vmName = sandboxIdOf(args.recipeResult)
      log.write('Pausing exe.dev computer')
      await client.pause(vmName, args.signal)
    })
  }

  async runResume(args: RecipeStepArgs<'runResume'>): Promise<EphemeralVmRecipeResumeResult> {
    const { context, signal } = args
    const log = logger(args.onStderr)
    try {
      const client = await this.requireClient()
      const vmName = sandboxIdOf(args.recipeResult)
      const projectRoot = projectRootOf(args.recipeResult)
      log.write('Waking exe.dev computer')
      await client.resume(vmName, signal)
      const sshKey = await this.deps.sshKey()
      const result = await this.connect(
        client,
        {
          name: vmName,
          status: 'running',
          sshDest: `${vmName}.exe.xyz`,
          tags: [],
          vcpus: null,
          createdAt: null
        },
        sshKey,
        projectRoot,
        context,
        signal
      )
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
        const tag = `${INSTANCE_LABEL}:${instanceId}`
        const matches = (await client.list(args.signal)).filter((vm) => vm.tags.includes(tag))
        for (const match of matches) {
          await client.remove(match.name, args.signal)
        }
      }
      if (instanceId) {
        await this.deps.accounts.forget(instanceId)
      }
    })
  }

  /** Not tied to the user's cancel: a cancelled create must still delete what it started. */
  private async discard(
    client: ExeApiClient,
    instanceId: string,
    created: ExeVm | null
  ): Promise<boolean> {
    try {
      if (created) {
        await client.remove(created.name)
        return true
      }
      const tag = `${INSTANCE_LABEL}:${instanceId}`
      const matches = (await client.list()).filter((vm) => vm.tags.includes(tag))
      await Promise.all(matches.map((match) => client.remove(match.name)))
      return true
    } catch {
      return false
    }
  }

  private async connect(
    client: ExeApiClient,
    vm: ExeVm,
    sshKey: CloudComputerSshKey,
    projectRoot: string,
    context: EphemeralVmRecipeContext,
    signal: AbortSignal | undefined
  ): Promise<EphemeralVmRecipeResult> {
    const host = vm.sshDest || `${vm.name}.exe.xyz`
    const setupCmd = [
      'mkdir -p ~/.ssh && chmod 700 ~/.ssh',
      `grep -qxF ${shellQuote(sshKey.publicKey)} ~/.ssh/authorized_keys 2>/dev/null || printf '%s\\n' ${shellQuote(sshKey.publicKey)} >> ~/.ssh/authorized_keys`,
      'chmod 600 ~/.ssh/authorized_keys',
      'cat /etc/ssh/ssh_host_ed25519_key.pub 2>/dev/null || true'
    ].join(' && ')
    const setup = await client.run(vm.name, { command: setupCmd, timeoutSeconds: 60 }, signal)
    const hostKeyLine = (setup.stdout ?? '').trim().split('\n').at(-1) ?? ''
    const hostKey = parseHostKey(hostKeyLine)
    if (hostKey) {
      await this.deps.trustHostKey({ host, port: 22, ...hostKey })
    }
    return {
      schemaVersion: 1,
      connection: {
        type: 'ssh',
        target: {
          label: context.workspaceName?.trim() || 'exe.dev computer',
          host,
          port: 22,
          username: 'exedev',
          identityFile: sshKey.privateKeyPath,
          identitiesOnly: true
        },
        projectRoot
      },
      userData: { provider: 'exe', sandboxId: vm.name }
    }
  }

  private async requireClient(): Promise<ExeApiClient> {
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
