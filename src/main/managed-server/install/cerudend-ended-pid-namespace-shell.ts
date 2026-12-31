import type { RemoteHostPlatform } from '../../ssh/remote-host/ssh-remote-platform'

/**
 * `cerudend_pns_ended <ns>`: 0 only when a same-boot lock's PID namespace is shown to have ended, the
 * guard's half of `cerudendLockHolderPidNamespaceEnded` (the caller has already required matching
 * machine identities on the lock and here). It checks, failing closed on anything unreadable:
 * - this is a WSL guest (interop registration or WSL session env);
 * - the lock is on the same device as `/` (the distro's own disk, not a shared `wsl --mount` disk);
 * - this shell is in the distro instance's top-level PID namespace: a WSL `/init` session process
 *   (SessionLeader or Relay) is visible in /proc, and it and this shell each have one NSpid entry,
 *   so neither sits in a namespace nested below the /proc mount's;
 * - every process this uid owns that still exists is placed: by its namespace link, or, when that
 *   link is unreadable (ptrace denied, as for `systemd --user` on a systemd distro), by a single
 *   NSpid entry in its status, which puts it in this /proc's own namespace (ours, so not `<ns>`).
 *   Our own namespace is among the links, and none is `<ns>`. A namespace started below this one
 *   shows its processes here, so a live holder in a container started inside this instance is
 *   still seen.
 * Off WSL a foreign namespace may be one this cannot see (a container's host), so it never counts.
 * The second argument names the file whose device must be /'s (default: the cerudend.lock).
 * `cerudend_owner_ns_ended <file> <boot line> <machine id>` applies the same rule to a launch-mutex owner file.
 */
export function posixEndedPidNamespaceShellFunction(host: RemoteHostPlatform): string[] {
  if (host.os === 'darwin') {
    return []
  }
  return [
    'cerudend_ns_top() { cerudend_nsv=$(sed -n "s/^NSpid:[[:space:]]*//p" "$1/status" 2>/dev/null); case "$cerudend_nsv" in "" | *[!0-9]*) return 1 ;; esac; }; ' +
      'cerudend_pns_ended() { cerudend_lkns=$1; { [ -e /proc/sys/fs/binfmt_misc/WSLInterop ] || [ -n "$WSL_DISTRO_NAME" ] || [ -n "$WSL_INTEROP" ]; } || return 1; ' +
      // Same device as /: a home shared on a `wsl --mount` disk can be another distro's too.
      'cerudend_ldev=$(stat -c %d "${2:-$cerudend_inst_lock}" 2>/dev/null); [ -n "$cerudend_ldev" ] && [ "$cerudend_ldev" = "$(stat -c %d / 2>/dev/null)" ] || return 1; ' +
      'cerudend_ns_top /proc/self || return 1; cerudend_ninit=0; set --; ' +
      'for cerudend_np in /proc/[0-9]*; do ' +
      'if [ "$cerudend_ninit" = 0 ] && read -r cerudend_nc 2>/dev/null < "$cerudend_np/comm"; then case "$cerudend_nc" in SessionLeader | "Relay("*")") ' +
      '[ "$(tr "\\000" "\\n" 2>/dev/null < "$cerudend_np/cmdline" | head -n 1)" = /init ] && cerudend_ns_top "$cerudend_np" && cerudend_ninit=1 ;; esac; fi; ' +
      // Why set --: positional words are split the same in sh and zsh; an unquoted list is not.
      '[ -O "$cerudend_np" ] && set -- "$@" "$cerudend_np/ns/pid"; done; ' +
      '[ "$cerudend_ninit" = 1 ] && [ "$#" -gt 0 ] || return 1; ' +
      // One ls reads every link. A link it could not read (ptrace denied, like `systemd --user`) is
      // judged by the world-readable status: one NSpid entry puts the process in this /proc's own
      // namespace, which is ours and not the lock's. Nested (2+ entries) or unreadable status keeps
      // the lock, unless the process has exited since the loop.
      'cerudend_nsl=$(ls -l "$@" 2>/dev/null); ' +
      'for cerudend_nl in "$@"; do case "$cerudend_nsl" in *" $cerudend_nl -> "*) ;; *) cerudend_nd=${cerudend_nl%/ns/pid}; cerudend_ns_top "$cerudend_nd" || { [ -e "$cerudend_nd" ] && return 1; } ;; esac; done; ' +
      'case "$cerudend_nsl" in *"pid:$cerudend_pns"*) ;; *) return 1 ;; esac; ' +
      'case "$cerudend_nsl" in *"pid:$cerudend_lkns"*) return 1 ;; esac; return 0; }; ' +
      // A launch-mutex owner file from a restarted instance on this kernel: line 1 is its boot/namespace identity, line 3 its machine id.
      'cerudend_owner_ns_ended() { [ -n "$cerudend_pns" ] && [ -n "$cerudend_lboot" ] && [ -n "$cerudend_lmid" ] && [ "$3" = "$cerudend_lmid" ] && [ "${2%:*}" = "${cerudend_lboot%:*}" ] || return 1; ' +
      'case "$2" in */?*) ;; *) return 1 ;; esac; [ "${2##*/}" != "$cerudend_pns" ] && cerudend_path_is_local "$1" && cerudend_pns_ended "${2##*/}" "$1"; };'
  ]
}
