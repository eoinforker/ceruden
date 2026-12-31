/** Capture before Ceruden inserts its managed-script shell. */
export const HOOK_PARENT_CAPTURE =
  'CERUDEN_HOOK_AGENT_PID="${PPID:-}"; export CERUDEN_HOOK_AGENT_PID; '

const DARWIN_PS_CAPTURE = [
  '    ceruden_agent_cmdline=$(exec /bin/ps -p "$ceruden_agent_pid" -o ppid=,args= 2>/dev/null)',
  '    ceruden_agent_cmdline=${ceruden_agent_cmdline#"${ceruden_agent_cmdline%%[! ]*}"}',
  '    ceruden_agent_ppid=${ceruden_agent_cmdline%% *}',
  '    ceruden_agent_cmdline=${ceruden_agent_cmdline#* }',
  '    ceruden_agent_cmdline=${ceruden_agent_cmdline#"${ceruden_agent_cmdline%%[! ]*}"}',
  // Match the shell on argv[0] only: an agent's prompt in its args can quote this wrapper.
  '    case "${ceruden_agent_cmdline%% *}" in sh|*/sh|dash|*/dash|bash|*/bash|zsh|*/zsh)',
  '      case "$ceruden_agent_cmdline" in *CERUDEN_HOOK_AGENT_PID=*)',
  '        case "$ceruden_agent_ppid" in ""|0|1|*[!0-9]*) ;; *) ceruden_agent_pid=$ceruden_agent_ppid ;; esac ;; esac ;; esac',
  // Match the host probe's timezone when comparing local-time lstart strings.
  '    ceruden_agent_start=$(TZ=UTC0 LC_ALL=C exec /bin/ps -p "$ceruden_agent_pid" -o lstart= 2>/dev/null)',
  '    ceruden_agent_start=${ceruden_agent_start#"${ceruden_agent_start%%[! ]*}"}',
  '    ceruden_agent_start=${ceruden_agent_start%"${ceruden_agent_start##*[! ]}"}',
  '    [ -z "$ceruden_agent_start" ] || ceruden_agent_process="{\\"pid\\":$ceruden_agent_pid,\\"platform\\":\\"darwin\\",\\"startTime\\":\\"$ceruden_agent_start\\"}"'
]

/** Linux reads /proc; macOS needs ps. With `reuseOnToolEvents`, a tool event (`ceruden_hook_tool_event`, set by
 *  the hook script) takes the pane's last ps answer for the same PID and launch; every other event asks ps
 *  again (Claude sends SessionStart first and Antigravity sends PreInvocation first), so a reused PID never
 *  inherits an old answer. Needs `buildPosixHookMetadataCacheLines` first. */
export function buildHookProcessCapture(
  options: { reuseOnToolEvents?: boolean; createCacheFile?: boolean } = {}
): string[] {
  const writeGuard = options.createCacheFile
    ? '[ -z "$ceruden_agent_cache" ] || { [ ! -f "$ceruden_agent_cache" ] && [ -z "$ceruden_agent_record" ]; }'
    : '[ ! -f "$ceruden_agent_cache" ]'
  const darwin = options.reuseOnToolEvents
    ? [
        '    ceruden_agent_cache= ceruden_agent_cached= ceruden_agent_header= ceruden_agent_key="$ceruden_agent_pid ${#CERUDEN_AGENT_LAUNCH_TOKEN}:${CERUDEN_AGENT_LAUNCH_TOKEN:-}"',
        // The pane's header cache file holds the record as its second line.
        '    if ceruden_hook_cache_file; then',
        '      ceruden_agent_cache=$ceruden_hook_cache_path',
        '      ceruden_hook_cache_read',
        '      ceruden_agent_header=$ceruden_hook_cache_line ceruden_agent_cached=$ceruden_hook_cache_agent',
        '    fi',
        `    case "\${ceruden_hook_tool_event:-}:$ceruden_agent_cached" in "1:$ceruden_agent_key {\\"pid\\":$ceruden_agent_pid,\\"platform\\":\\"darwin\\",\\"startTime\\":\\""?*'"}') ceruden_agent_process=\${ceruden_agent_cached#"$ceruden_agent_key "} ;; esac`,
        '    if [ -z "$ceruden_agent_process" ]; then',
        ...DARWIN_PS_CAPTURE.map((line) => `  ${line}`),
        // Only the hook's own caller (an unwrapped shell's PID is new on every run), and never over another
        // live agent sharing the pane, which would evict it on every switch.
        '      ceruden_agent_owner=${ceruden_agent_cached%% *}',
        '      case "$ceruden_agent_owner" in ""|*[!0-9]*|"$ceruden_agent_pid") ;; *) ! kill -0 "$ceruden_agent_owner" 2>/dev/null || ceruden_agent_cache= ;; esac',
        // A failed ps empties the record, so a later tool event can't reuse another process's answer.
        '      ceruden_agent_record=${ceruden_agent_process:+"$ceruden_agent_key $ceruden_agent_process"}',
        `      ${writeGuard} || [ "$ceruden_agent_pid" != "\${CERUDEN_HOOK_AGENT_PID:-}" ] || [ "$ceruden_agent_cached" = "$ceruden_agent_record" ] || ceruden_hook_cache_write "$ceruden_agent_cache" "$ceruden_agent_header" "$ceruden_agent_record"`,
        '    fi'
      ]
    : DARWIN_PS_CAPTURE
  return [
    'ceruden_agent_process= ceruden_agent_pid="${CERUDEN_HOOK_AGENT_PID:-}"',
    // Field 2 after the command name is ppid; field 20 is the start time in clock ticks since boot.
    'ceruden_agent_stat_fields() { ceruden_agent_ppid=${2-}; ceruden_agent_start=${20-}; }',
    '[ -z "${CERUDEN_PANE_KEY:-}" ] || case "$ceruden_agent_pid" in ""|*[!0-9]*) ;; *)',
    '  if [ -r "/proc/$ceruden_agent_pid/stat" ]; then',
    '    ceruden_agent_stat= ceruden_agent_line= ceruden_agent_boot= ceruden_agent_start= ceruden_agent_ppid= ceruden_agent_cmdline=',
    // Read to EOF: a command name may contain a newline, and the strip below takes the last ") ".
    '    while IFS= read -r ceruden_agent_line || [ -n "$ceruden_agent_line" ]; do ceruden_agent_stat="$ceruden_agent_stat$ceruden_agent_line "; ceruden_agent_line=; done 2>/dev/null < "/proc/$ceruden_agent_pid/stat"',
    '    ceruden_agent_stat_fields ${ceruden_agent_stat##*) }',
    // agy runs hooks via `sh -c`; a shell that forks for it leaves $PPID on that short-lived wrapper.
    '    case "${ceruden_agent_stat%%) *}" in *" (sh"|*" (dash"|*" (bash"|*" (zsh")',
    '      while IFS= read -r ceruden_agent_line || [ -n "$ceruden_agent_line" ]; do ceruden_agent_cmdline="$ceruden_agent_cmdline$ceruden_agent_line "; ceruden_agent_line=; done 2>/dev/null < "/proc/$ceruden_agent_pid/cmdline"',
    '      case "$ceruden_agent_cmdline" in *CERUDEN_HOOK_AGENT_PID=*)',
    '        case "$ceruden_agent_ppid" in ""|0|1|*[!0-9]*) ;; *)',
    '          if [ -r "/proc/$ceruden_agent_ppid/stat" ]; then',
    '            ceruden_agent_pid=$ceruden_agent_ppid ceruden_agent_stat= ceruden_agent_line= ceruden_agent_start=',
    '            while IFS= read -r ceruden_agent_line || [ -n "$ceruden_agent_line" ]; do ceruden_agent_stat="$ceruden_agent_stat$ceruden_agent_line "; ceruden_agent_line=; done 2>/dev/null < "/proc/$ceruden_agent_pid/stat"',
    '            ceruden_agent_stat_fields ${ceruden_agent_stat##*) }',
    '          fi ;; esac ;; esac ;; esac',
    '    IFS= read -r ceruden_agent_boot 2>/dev/null < /proc/sys/kernel/random/boot_id',
    '    case "$ceruden_agent_start" in ""|*[!0-9]*) ;; *)',
    '      [ -z "$ceruden_agent_boot" ] || ceruden_agent_process="{\\"pid\\":$ceruden_agent_pid,\\"platform\\":\\"linux\\",\\"startTime\\":\\"$ceruden_agent_boot:$ceruden_agent_start\\"}" ;; esac',
    // Bash sets OSTYPE on macOS; other shells still ask uname.
    '  elif case "${OSTYPE-}" in darwin*) ;; *) [ "$(uname -s 2>/dev/null)" = Darwin ] ;; esac; then',
    ...darwin,
    '  fi ;;',
    'esac',
    ...buildHookTmuxPaneCapture()
  ]
}

/** A tmux pane's own server, socket and pane id: a hook from inside tmux names a conversation its
 *  server, not the Ceruden pane, keeps alive; also a lookup hint for the host's attachment check. */
export function buildHookTmuxPaneCapture(): string[] {
  return [
    'ceruden_tmux_pane=',
    'case "${TMUX_PANE:-}" in %[0-9]*) [ -z "${TMUX:-}" ] || ceruden_tmux_pane="$TMUX_PANE ${TMUX%,*,*}" ;; esac',
    '[ "$ceruden_tmux_pane" != "${CERUDEN_INHERITED_TMUX:-}" ] || ceruden_tmux_pane='
  ]
}
