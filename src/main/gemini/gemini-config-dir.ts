import { posix, win32 } from 'node:path'
import { readEnvironmentVariable } from '../../shared/shell/launch/environment-overlay'
import { resolveHomeDirOverride } from '../filesystem/home-path-expansion'

/** Gemini CLI's `.gemini` directory under `GEMINI_CLI_HOME`, falling back to `homePath`. */
export function geminiConfigDir(
  env: Readonly<Record<string, string | undefined>>,
  homePath: string,
  platform: NodeJS.Platform = process.platform
): string {
  const join = platform === 'win32' ? win32.join : posix.join
  const cliHome = resolveHomeDirOverride(
    readEnvironmentVariable(env, 'GEMINI_CLI_HOME', platform),
    homePath,
    platform
  )
  return join(cliHome ?? homePath, '.gemini')
}
