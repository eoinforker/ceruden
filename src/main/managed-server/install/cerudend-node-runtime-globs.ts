import {
  CERUDEND_NODE_RUNTIME_DIR_PREFIX,
  CERUDEND_NODE_RUNTIME_POSIX_EXECUTABLE,
  CERUDEND_RUNTIMES_DIRNAME
} from '../../../shared/remote-runtime/cerudend-distribution/cerudend-artifacts'
import { CERUDEND_STANDALONE_POSIX_EXECUTABLE } from '../../../shared/remote-runtime/cerudend-distribution/cerudend-standalone-executable'
import { quotePosixShell } from '../../../shared/shell/launch/shell-argument-quoting'
import { RELAY_REMOTE_DIR } from './remote-install-root'
import { CERUDEND_MACHINE_HOMES_DIRNAME } from '../host-state/cerudend-machine-home'

/** POSIX shell glob words for cerudend's pinned Node runtimes; machine homes may hold other architectures, so callers must self-test each match. */
export function cerudendPosixNodeRuntimeGlobs(): [string, string] {
  const store = `${RELAY_REMOTE_DIR}/${CERUDEND_RUNTIMES_DIRNAME}/${CERUDEND_NODE_RUNTIME_DIR_PREFIX}`
  const executable = `/${CERUDEND_NODE_RUNTIME_POSIX_EXECUTABLE}`
  const machineStores = `${RELAY_REMOTE_DIR}/${CERUDEND_MACHINE_HOMES_DIRNAME}/`
  return [
    `"$HOME"/${quotePosixShell(store)}*${quotePosixShell(executable)}`,
    `"$HOME"/${quotePosixShell(machineStores)}*/${quotePosixShell(store)}*${quotePosixShell(executable)}`
  ]
}

/** POSIX shell glob words for installed standalone Bun `cerudend` slots (used by stdio bridge when no Node store is present). */
export function cerudendPosixStandaloneBinaryGlobs(): [string, string] {
  const base = `${RELAY_REMOTE_DIR}/`
  const executable = `/${CERUDEND_STANDALONE_POSIX_EXECUTABLE}`
  const machineStores = `${RELAY_REMOTE_DIR}/${CERUDEND_MACHINE_HOMES_DIRNAME}/`
  return [
    `"$HOME"/${quotePosixShell(base)}*${quotePosixShell(executable)}`,
    `"$HOME"/${quotePosixShell(machineStores)}*/${quotePosixShell(base)}*${quotePosixShell(executable)}`
  ]
}
