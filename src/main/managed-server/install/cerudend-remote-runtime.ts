import {
  CERUDEND_BUILD_TARGET_FILENAME,
  CERUDEND_LAUNCHER_FILENAME,
  CERUDEND_SERVER_ENTRY_FILENAME,
  CERUDEND_NODE_RUNTIME_DIR_PREFIX,
  CERUDEND_NODE_RUNTIME_MARKER_FILENAME,
  CERUDEND_NODE_RUNTIME_POSIX_EXECUTABLE,
  CERUDEND_RUNTIMES_DIRNAME,
  cerudendBunRuntimeFilename
} from '../../../shared/remote-runtime/cerudend-distribution/cerudend-artifacts'
import { CERUDEND_STANDALONE_POSIX_EXECUTABLE } from '../../../shared/remote-runtime/cerudend-distribution/cerudend-standalone-executable'
import { assertPosixCerudendHost } from './cerudend-remote-host-support'
import { quotePosixShell } from '../../../shared/shell/launch/shell-argument-quoting'
import { joinRemotePath, type RemoteHostPlatform } from '../../ssh/remote-host/ssh-remote-platform'

// Assign the long slot path once to reduce command size on the wire.
function assignCerudendSlot(directory: string): string {
  return `cerudend_slot=${quotePosixShell(directory.replace(/\/+$/, ''))}; `
}

// Rollback must still accept legacy single-entry slots; standalone binaries need no script entry.
export function selectCerudendSlotEntryCommand(
  host: RemoteHostPlatform,
  directory: string
): string {
  assertPosixCerudendHost(host)
  const standalone = `"$cerudend_slot"/${quotePosixShell(CERUDEND_STANDALONE_POSIX_EXECUTABLE)}`
  const server = `"$cerudend_slot"/${quotePosixShell(CERUDEND_SERVER_ENTRY_FILENAME)}`
  const launcher = `"$cerudend_slot"/${quotePosixShell(CERUDEND_LAUNCHER_FILENAME)}`
  return (
    `${assignCerudendSlot(directory)}` +
    `if [ -x ${standalone} ]; then cerudend_entry=; ` +
    `elif [ -f ${server} ]; then cerudend_entry=${server}; else cerudend_entry=${launcher}; fi`
  )
}

/** Set $cerudend_runtime or exit 78; callers decide what an absent marker means. */
export function cerudendNodeSlotRuntimeCommand(
  host: RemoteHostPlatform,
  directory: string,
  dirVar?: string
): string {
  assertPosixCerudendHost(host)
  const slotVar = dirVar ?? 'cerudend_slot'
  const nodeMarker = `"$${slotVar}"/${quotePosixShell(CERUDEND_NODE_RUNTIME_MARKER_FILENAME)}`
  const nodeRuntimePrefix = `"\${${slotVar}%/*}"/${quotePosixShell(
    `${CERUDEND_RUNTIMES_DIRNAME}/${CERUDEND_NODE_RUNTIME_DIR_PREFIX}`
  )}`
  const nodeExecutable = quotePosixShell(`/${CERUDEND_NODE_RUNTIME_POSIX_EXECUTABLE}`)
  return (
    `${dirVar ? '' : assignCerudendSlot(directory)}cerudend_node_sha=$(cat ${nodeMarker}) || exit 78; ` +
    // The digest becomes a path segment; reject non-SHA256 values.
    // Leading ( keeps the case pattern parseable inside command substitution.
    'case "$cerudend_node_sha" in ("" | *[!0-9a-f]*) exit 78;; esac; ' +
    '[ "${#cerudend_node_sha}" -eq 64 ] || exit 78; ' +
    `cerudend_runtime=${nodeRuntimePrefix}"$cerudend_node_sha"${nodeExecutable}; ` +
    '[ -x "$cerudend_runtime" ] || exit 78; '
  )
}

/** Keeps address space small under RLIMIT_AS: undici's WASM memory otherwise reserves 4-9 GiB (#37538).
 * Caps any WASM memory in cerudend at 64 MiB. Pinned Node only: older host Node rejects the flag. */
const CERUDEND_PINNED_NODE_FLAGS = '--disable-wasm-trap-handler --wasm-max-mem-pages=1024'

/** Also sets $cerudend_runtime_flags. Legacy host Node fallback must never hide an incomplete Node or Bun slot. */
export function selectCerudendSlotRuntimeCommand(
  host: RemoteHostPlatform,
  directory: string,
  legacyNodePath: string,
  options: { dirVar?: string } = {}
): string {
  assertPosixCerudendHost(host)
  const inDir = (name: string): string =>
    options.dirVar
      ? `"$${options.dirVar}"/${quotePosixShell(name)}`
      : quotePosixShell(joinRemotePath(host, directory, name))
  const standalone = inDir(CERUDEND_STANDALONE_POSIX_EXECUTABLE)
  const nodeMarker = inDir(CERUDEND_NODE_RUNTIME_MARKER_FILENAME)
  const runtime = inDir(cerudendBunRuntimeFilename(host.os))
  const target = inDir(CERUDEND_BUILD_TARGET_FILENAME)
  return (
    // One compound command: launch chains it with && after cd.
    `if [ -x ${standalone} ]; then cerudend_runtime=${standalone}; cerudend_runtime_flags=; ` +
    `elif [ -e ${nodeMarker} ]; then ${cerudendNodeSlotRuntimeCommand(host, directory, options.dirVar)}` +
    `cerudend_runtime_flags=${quotePosixShell(CERUDEND_PINNED_NODE_FLAGS)}; ` +
    `elif [ -e ${target} ] || [ -e ${runtime} ]; then ` +
    `[ -x ${runtime} ] || exit 78; cerudend_runtime=${runtime}; cerudend_runtime_flags=; ` +
    `else cerudend_runtime=${quotePosixShell(legacyNodePath)}; cerudend_runtime_flags=; fi`
  )
}
