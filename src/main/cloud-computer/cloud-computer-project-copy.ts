// Copies the project to the machine as Git history, so no Git sign-in is needed there to start work.
import { mkdtemp, open, rm, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { gitExecFileAsync } from '../git/command-runner/git-exec-file'
import type { CloudComputerExecClient } from './cloud-computer-exec-client'

const PART_BYTES = 32 * 1024 * 1024
const BUNDLE_TIMEOUT_MS = 30 * 60_000
const REMOTE_BUNDLE = '/tmp/ceruden-project.bundle'

export class ProjectCopyError extends Error {}

export type ProjectBundle = {
  path: string
  bytes: number
  head: { branch: string } | { commit: string }
  originUrl: string | null
  originHead: string | null
  shallow: string
  userName: string
  userEmail: string
  dispose: () => Promise<void>
}

async function read(cwd: string, args: string[]): Promise<string | null> {
  try {
    return (await gitExecFileAsync(args, { cwd })).stdout.trim() || null
  } catch {
    return null
  }
}

/** HTTPS so the machine's GitHub sign-in works, and never with a password someone put in the URL. */
export function portableOriginUrl(remote: string): string | null {
  const github = /^(?:ssh:\/\/)?git@github\.com[:/](.+?)(?:\.git)?\/?$/.exec(remote)
  if (github) {
    return `https://github.com/${github[1]}.git`
  }
  if (!URL.canParse(remote)) {
    return /^[\w.-]+@[\w.-]+:/.test(remote) ? remote : null
  }
  const url = new URL(remote)
  if (url.protocol === 'ssh:') {
    return remote
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    return null
  }
  url.username = ''
  url.password = ''
  return url.toString()
}

export async function bundleProject(
  repoPath: string,
  signal?: AbortSignal
): Promise<ProjectBundle> {
  const [commit, branch, remote, originHead, shallowBoundary, userName, userEmail] =
    await Promise.all([
      read(repoPath, ['rev-parse', '--verify', 'HEAD^{commit}']),
      read(repoPath, ['symbolic-ref', '--quiet', '--short', 'HEAD']),
      read(repoPath, ['config', '--get', 'remote.origin.url']),
      read(repoPath, ['symbolic-ref', '--quiet', 'refs/remotes/origin/HEAD']),
      readShallowBoundary(repoPath),
      read(repoPath, ['config', '--get', 'user.name']),
      read(repoPath, ['config', '--get', 'user.email'])
    ])
  if (!commit) {
    throw new ProjectCopyError('This project has no commits yet. Make one, then try again.')
  }
  const directory = await mkdtemp(join(tmpdir(), 'ceruden-project-'))
  const dispose = (): Promise<void> => rm(directory, { recursive: true, force: true })
  try {
    const path = join(directory, 'project.bundle')
    await gitExecFileAsync(
      ['bundle', 'create', path, 'HEAD', '--branches', '--tags', '--remotes=origin'],
      { cwd: repoPath, timeout: BUNDLE_TIMEOUT_MS, ...(signal ? { signal } : {}) }
    )
    return {
      path,
      bytes: (await stat(path)).size,
      head: branch ? { branch } : { commit },
      originUrl: remote ? portableOriginUrl(remote) : null,
      originHead,
      shallow: shallowBoundary,
      userName: userName ?? '',
      userEmail: userEmail ?? '',
      dispose
    }
  } catch (error) {
    await dispose()
    signal?.throwIfAborted()
    throw new ProjectCopyError(
      `Git couldn’t pack this project: ${error instanceof Error ? error.message : String(error)}`
    )
  }
}

/** A shallow clone's cut-off commits; without them Git refuses the history as incomplete. */
async function readShallowBoundary(repoPath: string): Promise<string> {
  if ((await read(repoPath, ['rev-parse', '--is-shallow-repository'])) !== 'true') {
    return ''
  }
  const roots = await read(repoPath, [
    'rev-list',
    '--max-parents=0',
    'HEAD',
    '--branches',
    '--tags',
    '--remotes=origin'
  ])
  return roots ?? ''
}

// Values arrive as variables, so a branch or folder name can never become shell code.
const CLONE_SCRIPT = `set -eu
cat /tmp/ceruden-project.part.* > "$BUNDLE"
rm -f /tmp/ceruden-project.part.*
rm -rf "$PROJECT_ROOT"
git init -q "$PROJECT_ROOT"
cd "$PROJECT_ROOT"
if [ -n "$SHALLOW" ]; then printf '%s\\n' "$SHALLOW" > .git/shallow; fi
git fetch -q --update-head-ok "$BUNDLE" '+refs/*:refs/*'
rm -f "$BUNDLE"
if [ -n "$HEAD_BRANCH" ]; then
  git symbolic-ref HEAD "refs/heads/$HEAD_BRANCH"
  git reset -q --hard
else
  git checkout -q --detach "$HEAD_COMMIT"
fi
if [ -n "$ORIGIN_URL" ]; then git remote add origin "$ORIGIN_URL"; fi
if [ -n "$ORIGIN_HEAD" ]; then git symbolic-ref refs/remotes/origin/HEAD "$ORIGIN_HEAD"; fi
if [ -n "$HEAD_BRANCH" ] && [ -n "$ORIGIN_URL" ] && git show-ref -q --verify "refs/remotes/origin/$HEAD_BRANCH"; then
  git branch -q --set-upstream-to "origin/$HEAD_BRANCH"
fi
if [ -n "$USER_NAME" ]; then git config --global user.name "$USER_NAME"; fi
if [ -n "$USER_EMAIL" ]; then git config --global user.email "$USER_EMAIL"; fi
`

export async function copyProjectToMachine(args: {
  client: CloudComputerExecClient
  sandboxId: string
  bundle: ProjectBundle
  projectRoot: string
  onProgress: (percent: number) => void
  signal?: AbortSignal
}): Promise<void> {
  const { bundle, client, sandboxId, signal } = args
  const file = await open(bundle.path, 'r')
  try {
    // Parts keep a large project out of memory and make a dropped upload cheap to repeat.
    for (let offset = 0, part = 0; offset < bundle.bytes; part += 1) {
      const buffer = new Uint8Array(Math.min(PART_BYTES, bundle.bytes - offset))
      const { bytesRead } = await file.read(buffer, 0, buffer.length, offset)
      if (bytesRead === 0) {
        throw new ProjectCopyError('The packed project changed while it was being copied.')
      }
      const name = `/tmp/ceruden-project.part.${String(part).padStart(6, '0')}`
      await client.upload(sandboxId, name, buffer.subarray(0, bytesRead), signal)
      offset += bytesRead
      args.onProgress(Math.floor((offset / bundle.bytes) * 100))
    }
  } finally {
    await file.close()
  }
  const result = await client.run(
    sandboxId,
    {
      command: `bash -c ${quote(CLONE_SCRIPT)}`,
      env: {
        BUNDLE: REMOTE_BUNDLE,
        PROJECT_ROOT: args.projectRoot,
        SHALLOW: bundle.shallow,
        HEAD_BRANCH: 'branch' in bundle.head ? bundle.head.branch : '',
        HEAD_COMMIT: 'commit' in bundle.head ? bundle.head.commit : '',
        ORIGIN_URL: bundle.originUrl ?? '',
        ORIGIN_HEAD: bundle.originHead ?? '',
        USER_NAME: bundle.userName,
        USER_EMAIL: bundle.userEmail
      },
      timeoutSeconds: 600
    },
    signal
  )
  if (result.exitCode !== 0) {
    throw new ProjectCopyError(
      result.timedOut
        ? 'Unpacking the project took more than 10 minutes.'
        : (result.stderr ?? '').trim().slice(-500) || 'Git couldn’t unpack the project there.'
    )
  }
}

function quote(script: string): string {
  return `'${script.replaceAll("'", `'\\''`)}'`
}
