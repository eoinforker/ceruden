import { ghExecFileAsync } from '../git/command-runner/hosted-cli/gh-exec-file'
import type { CloudComputerExecClient } from './cloud-computer-exec-client'

const TOKEN_PATH = '/tmp/ceruden-github-sign-in'

// The token travels as a file, because command text and variables end up in the provider's logs.
const SIGN_IN = `umask 077; gh auth login --hostname github.com --with-token < ${TOKEN_PATH} && gh auth setup-git; status=$?; rm -f ${TOKEN_PATH}; exit $status`

/** This computer's GitHub login, or null when gh is missing or signed out. */
export async function readGitHubToken(): Promise<string | null> {
  try {
    const { stdout } = await ghExecFileAsync(['auth', 'token', '--hostname', 'github.com'], {
      timeout: 5_000
    })
    return stdout.trim() || null
  } catch {
    return null
  }
}

export async function signInToGitHub(
  client: CloudComputerExecClient,
  sandboxId: string,
  token: string,
  signal?: AbortSignal
): Promise<boolean> {
  let uploaded = false
  try {
    await client.upload(sandboxId, TOKEN_PATH, new TextEncoder().encode(`${token}\n`), signal)
    uploaded = true
    const result = await client.run(
      sandboxId,
      { command: `sh -c '${SIGN_IN}'`, timeoutSeconds: 60 },
      signal
    )
    return result.exitCode === 0
  } catch (error) {
    if (uploaded) {
      await client
        .run(sandboxId, { command: `rm -f ${TOKEN_PATH}`, timeoutSeconds: 15 })
        .catch(() => undefined)
    }
    signal?.throwIfAborted()
    if (error instanceof Error && error.name === 'AbortError') {
      throw error
    }
    return false
  }
}
