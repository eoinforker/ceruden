// Encode only on folder changes; re-send each prompt so a child shell's report cannot stick.
export const BASH_CWD_REPORT_BLOCK = `__ceruden_osc133_cwd_report() {
  if [[ -n "\${MSYSTEM:-}" && -z "\${WSL_DISTRO_NAME:-}" ]]; then
    # Virtual MSYS mounts need a native path probe; never publish them as Windows root folders.
    case "$PWD" in /[A-Za-z]|/[A-Za-z]/*|//*) ;; *) return 0 ;; esac
  fi
  if [[ "$PWD" != "\${__ceruden_cwd_reported-}" ]]; then
    __ceruden_cwd_reported=$PWD
    local LC_ALL=C __ceruden_e= __ceruden_c __ceruden_i
    for (( __ceruden_i = 0; __ceruden_i < \${#PWD}; __ceruden_i++ )); do
      __ceruden_c=\${PWD:__ceruden_i:1}
      case $__ceruden_c in
        [A-Za-z0-9/._~-]) __ceruden_e+=$__ceruden_c ;;
        *) builtin printf -v __ceruden_c '%d' "'$__ceruden_c"; builtin printf -v __ceruden_c '%%%02X' $(( __ceruden_c & 255 )); __ceruden_e+=$__ceruden_c ;;
      esac
    done
    if [[ -n "\${MSYSTEM:-}" && -z "\${WSL_DISTRO_NAME:-}" && "$__ceruden_e" != //* ]]; then
      __ceruden_e="/\${__ceruden_e:1:1}:/\${__ceruden_e:3}"
    fi
    __ceruden_cwd_encoded=$__ceruden_e
  fi
  builtin printf '\\033]7;file://localhost%s\\007' "\${__ceruden_cwd_encoded-}"
}`

export const ZSH_CWD_REPORT_BLOCK = `__ceruden_cwd_report() {
  builtin emulate -L zsh
  builtin setopt no_multibyte
  if [[ $PWD != \${__ceruden_cwd_reported-} ]]; then
    builtin typeset -g __ceruden_cwd_reported=$PWD
    local __ceruden_e= __ceruden_c __ceruden_i
    for (( __ceruden_i = 1; __ceruden_i <= $#PWD; __ceruden_i++ )); do
      __ceruden_c=$PWD[__ceruden_i]
      case $__ceruden_c in
        ([A-Za-z0-9/._~-]) __ceruden_e+=$__ceruden_c ;;
        (*) builtin printf -v __ceruden_c '%d' "'$__ceruden_c"; builtin printf -v __ceruden_c '%%%02X' $(( __ceruden_c & 255 )); __ceruden_e+=$__ceruden_c ;;
      esac
    done
    builtin typeset -g __ceruden_cwd_encoded=$__ceruden_e
  fi
  builtin printf '\\033]7;file://localhost%s\\007' "\${__ceruden_cwd_encoded-}"
}`
