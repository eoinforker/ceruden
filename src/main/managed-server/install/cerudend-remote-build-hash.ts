import { CERUDEND_LAUNCHER_FILENAME } from '../../../shared/remote-runtime/cerudend-distribution/cerudend-artifacts'
import { CERUDEND_BUILD_HASH_FILENAME } from '../../../shared/remote-runtime/cerudend-distribution/cerudend-build-identity'
import { quotePosixShell } from '../../../shared/shell/launch/shell-argument-quoting'
import {
  execCerudendRemote,
  type CerudendRemoteExecTarget
} from './cerudend-remote-runtime-control'
import { cerudendWindowsSlotOpCommand } from './cerudend-remote-windows-node'
import { remoteSha256Command } from './remote-sha256-command'
import { CERUDEND_BUILD_HASH_MARKER as BUILD_HASH_MARKER } from '../host-state/cerudend-windows-host-script'
import {
  isWindowsRemoteHost,
  joinRemotePath,
  type RemoteHostPlatform
} from '../../ssh/remote-host/ssh-remote-platform'

export async function readRemoteCerudendBuildHash(
  target: CerudendRemoteExecTarget,
  remoteInstallDir: string
): Promise<string> {
  const output = await execCerudendRemote(
    target,
    remoteCerudendBuildHashCommand(target.host, remoteInstallDir)
  )
  const match = output.match(new RegExp(`${BUILD_HASH_MARKER}\\s+([a-fA-F0-9]{16})`, 'u'))
  if (!match?.[1]) {
    throw new Error('Could not verify the installed cerudend build hash.')
  }
  return match[1].toLowerCase()
}

export function remoteCerudendBuildHashCommand(
  host: RemoteHostPlatform,
  remoteInstallDir: string
): string {
  if (isWindowsRemoteHost(host)) {
    return cerudendWindowsSlotOpCommand(host, remoteInstallDir, 'build-hash', [
      joinRemotePath(host, remoteInstallDir, CERUDEND_LAUNCHER_FILENAME)
    ])
  }
  const buildHashPath = quotePosixShell(
    joinRemotePath(host, remoteInstallDir, CERUDEND_BUILD_HASH_FILENAME)
  )
  const standalonePath = quotePosixShell(joinRemotePath(host, remoteInstallDir, 'cerudend'))
  const path = quotePosixShell(joinRemotePath(host, remoteInstallDir, CERUDEND_LAUNCHER_FILENAME))
  // Prefer precomputed `.build-hash` for standalone Bun slots (avoids hashing a ~95 MB binary over SSH);
  // fall back to sha256sum/shasum on the launcher or standalone executable.
  return [
    `if [ -f ${standalonePath} ] && [ -r ${buildHashPath} ]; then`,
    `ceruden_hash=$(tr -d '\\r\\n' < ${buildHashPath});`,
    `case "$ceruden_hash" in [0-9a-fA-F][0-9a-fA-F][0-9a-fA-F][0-9a-fA-F][0-9a-fA-F][0-9a-fA-F][0-9a-fA-F][0-9a-fA-F][0-9a-fA-F][0-9a-fA-F][0-9a-fA-F][0-9a-fA-F][0-9a-fA-F][0-9a-fA-F][0-9a-fA-F][0-9a-fA-F]) printf '%s %s\\n' ${quotePosixShell(BUILD_HASH_MARKER)} "$ceruden_hash"; exit 0;; esac; fi;`,
    `if [ -f ${standalonePath} ] && [ -r ${standalonePath} ]; then ceruden_target=${standalonePath};`,
    `elif [ -f ${path} ] && [ -r ${path} ]; then ceruden_target=${path}; else exit 1; fi;`,
    `ceruden_hash=$(${remoteSha256Command('"$ceruden_target"')});`,
    `case "$ceruden_hash" in [0-9a-fA-F][0-9a-fA-F]*) printf '%s %.16s\\n' ${quotePosixShell(BUILD_HASH_MARKER)} "$ceruden_hash";; esac`
  ].join(' ')
}
