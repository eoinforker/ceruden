import {
  findTransport,
  PRIMARY_RUNTIME_METADATA_FILE,
  type RuntimeMetadata
} from '../../../shared/remote-runtime/bootstrap/runtime-bootstrap'
import {
  CERUDEND_LAUNCHER_FILENAME,
  CERUDEND_SERVER_ENTRY_FILENAME
} from '../../../shared/remote-runtime/cerudend-distribution/cerudend-artifacts'
import { CERUDEND_STANDALONE_POSIX_EXECUTABLE } from '../../../shared/remote-runtime/cerudend-distribution/cerudend-standalone-executable'
import { quotePosixShell } from '../../../shared/shell/launch/shell-argument-quoting'
import { CERUDEND_LOCK_FILE_NAME } from '../../cerudend/instance-lock/cerudend-instance-lock'
import { joinRemotePath, type RemoteHostPlatform } from '../../ssh/remote-host/ssh-remote-platform'
import {
  CERUDEND_PID_FILENAME,
  posixProcessAliveShellFunction,
  posixProcessArgsShellFunction
} from './cerudend-remote-host-support'
import {
  CERUDEND_LAUNCH_REUSED_MARKER,
  posixLaunchBootIdentityAssignment,
  posixMachineIdAssignment,
  posixSlotServerArgsMatchShellFunction,
  writeCerudendPidAtomicallyCommand
} from './cerudend-remote-pid-marker'

export const CERUDEND_RUNTIME_METADATA_MAX_BYTES = 64 * 1024

export function parseEndpointPort(
  endpoint: string | null | undefined,
  options: { websocketOnly?: boolean } = {}
): number | null {
  if (!endpoint) {
    return null
  }
  try {
    const url = new URL(endpoint)
    const isWs = url.protocol === 'ws:' || url.protocol === 'wss:'
    const isHttp = url.protocol === 'http:' || url.protocol === 'https:'
    if (!isWs && (options.websocketOnly || !isHttp)) {
      return null
    }
    const port = url.port
      ? Number(url.port)
      : url.protocol === 'ws:' || url.protocol === 'http:'
        ? 80
        : 443
    return Number.isInteger(port) && port > 0 && port <= 65_535 ? port : null
  } catch {
    return null
  }
}

function isTransportEntry(value: unknown): value is RuntimeMetadata['transports'][number] {
  return (
    typeof value === 'object' &&
    value !== null &&
    !Array.isArray(value) &&
    'kind' in value &&
    typeof value.kind === 'string' &&
    'endpoint' in value &&
    typeof value.endpoint === 'string'
  )
}

function isRuntimeMetadataRecord(value: unknown): value is RuntimeMetadata {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return false
  }
  if (!('pid' in value) || typeof value.pid !== 'number') {
    return false
  }
  if ('transports' in value && value.transports !== undefined) {
    return Array.isArray(value.transports) && value.transports.every(isTransportEntry)
  }
  return 'transport' in value && isTransportEntry(value.transport)
}

/** Extracts a runtime's pid, runtimeId, and websocket port from `ceruden-runtime.json`. */
export function parseCerudendRuntimeMetadataEndpoint(
  raw: string,
  expectedRuntimeId?: string | null
): { pid: number; port: number; runtimeId: string | null } | null {
  if (!raw.trim() || Buffer.byteLength(raw, 'utf8') > CERUDEND_RUNTIME_METADATA_MAX_BYTES) {
    return null
  }
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    return null
  }
  if (!isRuntimeMetadataRecord(parsed) || !Number.isSafeInteger(parsed.pid) || parsed.pid <= 0) {
    return null
  }
  const runtimeId =
    typeof parsed.runtimeId === 'string' && parsed.runtimeId ? parsed.runtimeId : null
  if (expectedRuntimeId && runtimeId !== expectedRuntimeId) {
    return null
  }
  const ws = findTransport(parsed, 'websocket')
  const port = parseEndpointPort(ws?.endpoint, { websocketOnly: true })
  return port === null ? null : { pid: parsed.pid, port, runtimeId }
}

export function parseLaunchMarkerPid(output: string, marker: string): number | null {
  const lines = output.split(/\r?\n/u).map((line) => line.trim())
  const idx = lines.lastIndexOf(marker)
  if (idx === -1) {
    return null
  }
  const next = lines[idx + 1] ?? ''
  if (!/^[1-9]\d*$/u.test(next)) {
    return null
  }
  const pid = Number(next)
  return Number.isSafeInteger(pid) ? pid : null
}

export function parseReusedIncumbentPid(output: string): number | null {
  return parseLaunchMarkerPid(output, CERUDEND_LAUNCH_REUSED_MARKER)
}

/** Shell fragment verifying that `cerudend_mm` (metadata mtime) and `cerudend.lock` match the current incarnation of `pidExpr`. */
export function posixMetadataIncarnationCheckShell(
  host: RemoteHostPlatform,
  pidExpr: string,
  lockPath: string
): string {
  return host.os === 'darwin'
    ? `cerudend_ls=$(TZ=UTC LC_ALL=C ps -o lstart= -p ${pidExpr} 2>/dev/null | sed 's/^ *//; s/  */ /g'); ` +
        'cerudend_psec=$(TZ=UTC LC_ALL=C date -j -f "%a %b %e %T %Y" "$cerudend_ls" +%s 2>/dev/null); ' +
        'case "$cerudend_mm:$cerudend_psec" in [0-9]*:[0-9]*) [ "$cerudend_mm" -ge "$((cerudend_psec - 1))" ] || exit 0 ;; *) exit 0 ;; esac; ' +
        `if [ -e ${lockPath} ]; then cerudend_lkp=$(sed -n 's/.*"pid"[[:space:]]*:[[:space:]]*\\([1-9][0-9]*\\).*/\\1/p' ${lockPath} 2>/dev/null | head -n 1); [ "$cerudend_lkp" = ${pidExpr} ] || exit 0; fi;`
    : 'cerudend_bt=$(while read -r cerudend_k cerudend_v _; do [ "$cerudend_k" = "btime" ] && { printf "%s" "$cerudend_v"; break; }; done < /proc/stat 2>/dev/null); ' +
        `cerudend_pt=$(cerudend_ps=$(cat "/proc/${pidExpr.replace(/^"|"$/gu, '')}/stat" 2>/dev/null) && printf "%s\\n" "\${cerudend_ps##*") "}" | { read -r _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ cerudend_p20 _ && printf "%s" "$cerudend_p20"; }); ` +
        'cerudend_hz=$(getconf CLK_TCK 2>/dev/null); case "$cerudend_hz" in "" | 0* | *[!0-9]*) cerudend_hz=100 ;; esac; ' +
        'case "$cerudend_mm:$cerudend_bt:$cerudend_pt" in [0-9]*:[0-9]*:[0-9]*) cerudend_psec=$((cerudend_bt + cerudend_pt / cerudend_hz)); [ "$cerudend_mm" -ge "$((cerudend_psec - 1))" ] || exit 0 ;; *) exit 0 ;; esac; ' +
        `if [ -e ${lockPath} ]; then ` +
        `cerudend_lkp=$(sed -n 's/.*"pid"[[:space:]]*:[[:space:]]*\\([1-9][0-9]*\\).*/\\1/p' ${lockPath} 2>/dev/null | head -n 1); [ "$cerudend_lkp" = ${pidExpr} ] || exit 0; ` +
        `cerudend_lkt=$(sed -n 's/.*"linuxStartTicks"[[:space:]]*:[[:space:]]*"\\([0-9]*\\)".*/\\1/p' ${lockPath} 2>/dev/null | head -n 1); [ -z "$cerudend_lkt" ] || [ "$cerudend_lkt" = "$cerudend_pt" ] || exit 0; ` +
        `cerudend_lkb=$(sed -n 's/.*"bootId"[[:space:]]*:[[:space:]]*"\\([^"]*\\)".*/\\1/p' ${lockPath} 2>/dev/null | head -n 1); cerudend_cb=$(cat /proc/sys/kernel/random/boot_id 2>/dev/null); [ -z "$cerudend_lkb" ] || { [ -n "$cerudend_cb" ] && [ "$cerudend_lkb" = "$cerudend_cb" ]; } || exit 0; ` +
        `cerudend_lkn=$(sed -n 's/.*"linuxPidNs"[[:space:]]*:[[:space:]]*"\\([^"]*\\)".*/\\1/p' ${lockPath} 2>/dev/null | head -n 1); cerudend_cn=$(readlink /proc/self/ns/pid 2>/dev/null); cerudend_cn=\${cerudend_cn#*:}; [ -z "$cerudend_lkn" ] || { [ -n "$cerudend_cn" ] && [ "$cerudend_lkn" = "$cerudend_cn" ]; } || exit 0; fi;`
}

/** Reads `ceruden-runtime.json` only after proving `pid` is a live server for this slot and its current incarnation owns the metadata snapshot. */
export function posixLiveSlotMetadataCommand(input: {
  host: RemoteHostPlatform
  userDataDir: string
  remoteInstallDir: string
  pid: number
  legacyNodePath?: string
}): string {
  const metadataPath = quotePosixShell(
    joinRemotePath(input.host, input.userDataDir, PRIMARY_RUNTIME_METADATA_FILE)
  )
  const lockPath = quotePosixShell(
    joinRemotePath(input.host, input.userDataDir, CERUDEND_LOCK_FILE_NAME)
  )
  const launcher = quotePosixShell(
    joinRemotePath(input.host, input.remoteInstallDir, CERUDEND_LAUNCHER_FILENAME)
  )
  const server = quotePosixShell(
    joinRemotePath(input.host, input.remoteInstallDir, CERUDEND_SERVER_ENTRY_FILENAME)
  )
  const standalone = quotePosixShell(
    joinRemotePath(input.host, input.remoteInstallDir, CERUDEND_STANDALONE_POSIX_EXECUTABLE)
  )
  const statStampExpr =
    input.host.os === 'darwin'
      ? `stat -f "%m:%i" ${metadataPath} 2>/dev/null`
      : `stat -c "%Y:%i" ${metadataPath} 2>/dev/null`
  const pid = String(input.pid)
  return [
    `[ -r ${metadataPath} ] || exit 0;`,
    `cerudend_st1=$(${statStampExpr}); [ -n "$cerudend_st1" ] || exit 0;`,
    `cerudend_raw=$(head -c ${CERUDEND_RUNTIME_METADATA_MAX_BYTES + 1} ${metadataPath} 2>/dev/null) || exit 0;`,
    `cerudend_st2=$(${statStampExpr}); [ "$cerudend_st1" = "$cerudend_st2" ] || exit 0;`,
    'cerudend_mm=${cerudend_st1%%:*};',
    posixProcessAliveShellFunction(),
    posixProcessArgsShellFunction(),
    `cerudend_launcher=${launcher}; cerudend_server=${server}; cerudend_standalone=${standalone}; cerudend_legacy_rt=${quotePosixShell(input.legacyNodePath ?? '')};`,
    posixSlotServerArgsMatchShellFunction(),
    `cerudend_alive ${pid} && cerudend_ma=$(cerudend_args ${pid}) && cerudend_matches_args "$cerudend_ma" || exit 0;`,
    posixMetadataIncarnationCheckShell(input.host, pid, lockPath),
    'printf "%s\\n" "$cerudend_raw"'
  ].join(' ')
}

/** Repairs a missing/stale `.cerudend-pid` while holding the slot launch mutex and revalidating ownership. */
export function posixRepairVerifiedSlotPidCommand(input: {
  host: RemoteHostPlatform
  userDataDir: string
  remoteInstallDir: string
  pid: number
  runtimeId: string
  legacyNodePath?: string
}): string {
  const pidPath = quotePosixShell(
    joinRemotePath(input.host, input.remoteInstallDir, CERUDEND_PID_FILENAME)
  )
  const metadataPath = quotePosixShell(
    joinRemotePath(input.host, input.userDataDir, PRIMARY_RUNTIME_METADATA_FILE)
  )
  const lockBase = quotePosixShell(
    joinRemotePath(input.host, input.remoteInstallDir, '.cerudend-launch.lock')
  )
  const launcher = quotePosixShell(
    joinRemotePath(input.host, input.remoteInstallDir, CERUDEND_LAUNCHER_FILENAME)
  )
  const server = quotePosixShell(
    joinRemotePath(input.host, input.remoteInstallDir, CERUDEND_SERVER_ENTRY_FILENAME)
  )
  const standalone = quotePosixShell(
    joinRemotePath(input.host, input.remoteInstallDir, CERUDEND_STANDALONE_POSIX_EXECUTABLE)
  )
  const pid = String(input.pid)
  return [
    `cerudend_pid=${pidPath}; cerudend_llock=${lockBase}; cerudend_ldir="$cerudend_llock.d";`,
    `[ "$(cat "$cerudend_pid" 2>/dev/null)" = ${pid} ] && exit 0;`,
    posixProcessAliveShellFunction(),
    posixProcessArgsShellFunction(),
    `cerudend_launcher=${launcher}; cerudend_server=${server}; cerudend_standalone=${standalone}; cerudend_legacy_rt=${quotePosixShell(input.legacyNodePath ?? '')};`,
    posixSlotServerArgsMatchShellFunction(),
    `${posixLaunchBootIdentityAssignment(input.host)} cerudend_lnode=$(uname -n 2>/dev/null || :);`,
    posixMachineIdAssignment(input.host),
    'cerudend_lid=${cerudend_lmid:-$cerudend_lnode};',
    'cerudend_self_start=$(if cerudend_ps=$(cat "/proc/$$/stat" 2>/dev/null); then printf "%s\\n" "${cerudend_ps##*") "}" | { read -r _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ cerudend_p20 _ && printf "%s" "$cerudend_p20"; }; else TZ=UTC LC_ALL=C ps -o lstart= -p "$$" 2>/dev/null; fi);',
    'cerudend_otag=$(printf "%s" "${cerudend_lid:-local}_${cerudend_lboot:-noboot}" | tr -c "A-Za-z0-9_-" "_");',
    'cerudend_ofile="owner.r_${cerudend_otag}.$$"; cerudend_ltmp="$cerudend_llock.rtmp.${cerudend_otag}.$$"; cerudend_lheld=0; cerudend_flk=;',
    'trap \'rm -f "$cerudend_ltmp" 2>/dev/null; if [ "$cerudend_lheld" = 1 ]; then rm -f "$cerudend_ldir/$cerudend_ofile" 2>/dev/null; rmdir "$cerudend_ldir" 2>/dev/null; fi; exec 9>&- 2>/dev/null\' EXIT;',
    ...(input.host.os === 'darwin'
      ? []
      : [
          'if command -v flock >/dev/null 2>&1 && { command exec 9>>"$cerudend_llock.flk"; } 2>/dev/null; then cerudend_fe=$(LC_ALL=C flock -x -n 9 2>&1); cerudend_fr=$?; if [ "$cerudend_fr" -eq 0 ]; then cerudend_flk=flock; elif [ "$cerudend_fr" -eq 1 ] && [ -z "$cerudend_fe" ]; then exit 0; else exec 9>&-; fi; fi;'
        ]),
    'if mkdir "$cerudend_ldir" 2>/dev/null; then',
    'if ( umask 077; printf "%s\\n%s\\n%s\\n%s\\n" "$cerudend_lboot" "$cerudend_self_start" "$cerudend_lid" "$cerudend_flk" > "$cerudend_ltmp" ) 2>/dev/null && { ln "$cerudend_ltmp" "$cerudend_ldir/$cerudend_ofile" 2>/dev/null || { [ ! -e "$cerudend_ldir/$cerudend_ofile" ] && command mv "$cerudend_ltmp" "$cerudend_ldir/$cerudend_ofile" 2>/dev/null; }; }; then',
    'rm -f "$cerudend_ltmp" 2>/dev/null; cerudend_oc=$(ls -1 "$cerudend_ldir" 2>/dev/null | grep -c "^owner\\.");',
    'if [ "${cerudend_oc:-0}" -eq 1 ] && [ -e "$cerudend_ldir/$cerudend_ofile" ]; then cerudend_lheld=1;',
    `cerudend_rpb=$(head -n 1 "$cerudend_pid-boot" 2>/dev/null); cerudend_rm=$(head -c ${CERUDEND_RUNTIME_METADATA_MAX_BYTES + 1} ${metadataPath} 2>/dev/null);`,
    'cerudend_rm_pid=$(printf "%s\\n" "$cerudend_rm" | sed -n \'s/.*"pid"[[:space:]]*:[[:space:]]*\\([1-9][0-9]*\\).*/\\1/p\' | head -n 1);',
    `if [ "$(cat "$cerudend_pid" 2>/dev/null)" != ${pid} ] && { [ -z "$cerudend_rpb" ] || [ "$cerudend_rpb" = "$cerudend_lboot" ]; } && [ "$cerudend_rm_pid" = ${pid} ] && printf "%s\\n" "$cerudend_rm" | grep -qF ${quotePosixShell(`"${input.runtimeId}"`)} && cerudend_alive ${pid} && cerudend_ma=$(cerudend_args ${pid}) && cerudend_matches_args "$cerudend_ma"; then`,
    `( umask 077; ${writeCerudendPidAtomicallyCommand(pid, '$cerudend_pid')} ); fi;`,
    'else rm -f "$cerudend_ldir/$cerudend_ofile" 2>/dev/null; rmdir "$cerudend_ldir" 2>/dev/null; fi;',
    'else rm -f "$cerudend_ltmp" 2>/dev/null; rmdir "$cerudend_ldir" 2>/dev/null; fi; fi'
  ].join(' ')
}
