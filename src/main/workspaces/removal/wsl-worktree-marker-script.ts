import { quotePosixShell } from '../../../shared/shell/launch/shell-argument-quoting'
import type { RemoveLocalWorktreeMarkerOptions } from './local-worktree-filesystem'

const PARSE_CERUDEN_GITDIR_LINE = [
  'ceruden_line=$(LC_ALL=C head -n 1 ./.git)',
  'ceruden_line="${ceruden_line%"${ceruden_line##*[![:space:]]}"}"',
  'case "$ceruden_line" in [Gg][Ii][Tt][Dd][Ii][Rr]:*) ceruden_gitdir=${ceruden_line#*:}; ceruden_gitdir="${ceruden_gitdir#"${ceruden_gitdir%%[![:space:]]*}"}" ;; *) ceruden_gitdir="" ;; esac'
].join(' && ')

const VERIFY_MARKER_BATCH_AND_RM = quotePosixShell(
  [
    'ceruden_t=$1; ceruden_rm=$2; ceruden_mid=$3; ceruden_sgd=$4; shift 4;',
    '[ "$(LC_ALL=C stat -c \'%F#%d:%i\' -- "$ceruden_t" 2>/dev/null)" = "$ceruden_rm" ] || exit 4;',
    '[ "$(LC_ALL=C stat -c \'%F#%d:%i\' -- . 2>/dev/null)" = "$ceruden_rm" ] || exit 4;',
    "if ceruden_m=$(LC_ALL=C stat -c '%F#%d:%i' -- ./.git 2>&1); then",
    "case \"$ceruden_m\" in 'regular file#'*|'regular empty file#'*) ;; *) exit 4 ;; esac;",
    '[ "${ceruden_m#*#}" = "$ceruden_mid" ] || exit 4;',
    'ceruden_line=$(LC_ALL=C head -n 1 ./.git) || exit 4;',
    'ceruden_line="${ceruden_line%"${ceruden_line##*[![:space:]]}"}";',
    'case "$ceruden_line" in [Gg][Ii][Tt][Dd][Ii][Rr]:*) ceruden_gd=${ceruden_line#*:}; ceruden_gd="${ceruden_gd#"${ceruden_gd%%[![:space:]]*}"}" ;; *) ceruden_gd="" ;; esac;',
    '[ "$ceruden_gd" = "$ceruden_sgd" ] || exit 4;',
    'LC_ALL=C exec rm -rf -- "$@";',
    "else case \"$ceruden_m\" in *': No such file or directory'|*': Not a directory') exit 0 ;; *) printf '%s\\n' \"$ceruden_m\" >&2; exit 1 ;; esac; fi"
  ].join(' ')
)

const VERIFY_MARKERLESS_BATCH_AND_RM = quotePosixShell(
  [
    'ceruden_t=$1; ceruden_rm=$2; shift 2;',
    '[ "$(LC_ALL=C stat -c \'%F#%d:%i\' -- "$ceruden_t" 2>/dev/null)" = "$ceruden_rm" ] || exit 4;',
    '[ "$(LC_ALL=C stat -c \'%F#%d:%i\' -- . 2>/dev/null)" = "$ceruden_rm" ] || exit 4;',
    "if LC_ALL=C stat -c '%F' -- ./.git >/dev/null 2>&1; then exit 4; fi;",
    'LC_ALL=C exec rm -rf -- "$@"'
  ].join(' ')
)

// Pin the sweep to a subshell cwd verified against ceruden_root_meta, re-verify before each rm batch, and exit the subshell before rmdir (#16463).
export function buildWslMarkerLastScript(
  target: string,
  {
    expectedMarker,
    forbidAnyMarker = false,
    expectedRoot,
    requireMarker = false
  }: RemoveLocalWorktreeMarkerOptions
): string {
  const expectedClause = forbidAnyMarker
    ? ' || true'
    : expectedMarker !== undefined
      ? ` || [ "$ceruden_gitdir#$ceruden_marker_ino" != ${quotePosixShell(expectedMarker)} ]`
      : ''
  const expectedRootClause =
    expectedRoot !== undefined
      ? `if [ "\${ceruden_root_meta#*#}" != ${quotePosixShell(expectedRoot)} ]; then exit 4; fi;`
      : ''
  const markerlessBranch = requireMarker
    ? "if LC_ALL=C stat -c '%F' -- ./.git >/dev/null 2>&1; then exit 4; fi;"
    : [
        "if LC_ALL=C stat -c '%F' -- ./.git >/dev/null 2>&1; then exit 4; fi &&",
        `ceruden_find_status=0; LC_ALL=C find -P . -mindepth 1 -maxdepth 1 ! -name .git -exec sh -c ${VERIFY_MARKERLESS_BATCH_AND_RM} sh "$ceruden_target" "$ceruden_root_meta" {} + || ceruden_find_status=$?;`,
        'ceruden_cur_root=$(LC_ALL=C stat -c \'%F#%d:%i\' -- "$ceruden_target") || exit $? &&',
        'case "$ceruden_cur_root" in \'directory#\'*) ;; *) echo "Refusing to delete non-directory worktree path" >&2; exit 3 ;; esac &&',
        'if [ "$ceruden_cur_root" != "$ceruden_root_meta" ]; then exit 4; fi &&',
        "if ceruden_after=$(LC_ALL=C stat -c '%F' -- ./.git 2>&1); then exit 4;",
        'else case "$ceruden_after" in *\': No such file or directory\'|*\': Not a directory\') if [ "$ceruden_find_status" -ne 0 ]; then exit "$ceruden_find_status"; fi ;; *) printf \'%s\\n\' "$ceruden_after" >&2; exit 1 ;; esac; fi;'
      ].join(' ')
  return [
    `ceruden_target=${target};`,
    'ceruden_root_meta=$(LC_ALL=C stat -c \'%F#%d:%i\' -- "$ceruden_target") || exit $?;',
    'case "$ceruden_root_meta" in \'directory#\'*) ;; *) echo "Refusing to delete non-directory worktree path" >&2; exit 3 ;; esac;',
    expectedRootClause,
    '( cd -P -- "$ceruden_target" || exit $?;',
    "ceruden_pwd_meta=$(LC_ALL=C stat -c '%F#%d:%i' -- .) || exit $?;",
    'if [ "$ceruden_pwd_meta" != "$ceruden_root_meta" ]; then exit 4; fi;',
    "if ceruden_meta=$(LC_ALL=C stat -c '%F#%d:%i#%i' -- ./.git 2>&1); then ceruden_has_git=1;",
    "else case \"$ceruden_meta\" in *': No such file or directory'|*': Not a directory') ceruden_has_git=0 ;; *) printf '%s\\n' \"$ceruden_meta\" >&2; exit 1 ;; esac; fi;",
    'if [ "$ceruden_has_git" = 1 ]; then',
    "case \"$ceruden_meta\" in 'regular file#'*|'regular empty file#'*) ;; *) exit 4 ;; esac &&",
    'ceruden_rest=${ceruden_meta#*#} && ceruden_marker_id=${ceruden_rest%#*} && ceruden_marker_ino=${ceruden_rest#*#} &&',
    `${PARSE_CERUDEN_GITDIR_LINE} &&`,
    `if [ -z "$ceruden_gitdir" ]${expectedClause}; then exit 4; fi &&`,
    'ceruden_saved_gitdir=$ceruden_gitdir &&',
    `ceruden_find_status=0; if [ -n "$(LC_ALL=C find -P . -mindepth 1 -maxdepth 1 -name .git -print)" ]; then LC_ALL=C find -P . -mindepth 1 -maxdepth 1 ! -name .git -exec sh -c ${VERIFY_MARKER_BATCH_AND_RM} sh "$ceruden_target" "$ceruden_root_meta" "$ceruden_marker_id" "$ceruden_saved_gitdir" {} + || ceruden_find_status=$?; else LC_ALL=C find -P . -mindepth 1 -maxdepth 1 \\( ! -iname .git -o ! -samefile ./.git \\) -exec sh -c ${VERIFY_MARKER_BATCH_AND_RM} sh "$ceruden_target" "$ceruden_root_meta" "$ceruden_marker_id" "$ceruden_saved_gitdir" {} + || ceruden_find_status=$?; fi;`,
    'ceruden_cur_root=$(LC_ALL=C stat -c \'%F#%d:%i\' -- "$ceruden_target") || exit $? &&',
    'case "$ceruden_cur_root" in \'directory#\'*) ;; *) echo "Refusing to delete non-directory worktree path" >&2; exit 3 ;; esac &&',
    'if [ "$ceruden_cur_root" != "$ceruden_root_meta" ]; then exit 4; fi &&',
    "if ceruden_after=$(LC_ALL=C stat -c '%F#%d:%i' -- ./.git 2>&1); then",
    "case \"$ceruden_after\" in 'regular file#'*|'regular empty file#'*) ;; *) exit 4 ;; esac &&",
    'if [ "${ceruden_after#*#}" != "$ceruden_marker_id" ]; then exit 4; fi &&',
    `${PARSE_CERUDEN_GITDIR_LINE} &&`,
    'if [ "$ceruden_gitdir" != "$ceruden_saved_gitdir" ]; then exit 4; fi &&',
    'if [ "$ceruden_find_status" -ne 0 ]; then exit "$ceruden_find_status"; fi &&',
    'LC_ALL=C rm -f -- ./.git;',
    'else case "$ceruden_after" in *\': No such file or directory\'|*\': Not a directory\') if [ "$ceruden_find_status" -ne 0 ]; then exit "$ceruden_find_status"; fi ;; *) printf \'%s\\n\' "$ceruden_after" >&2; exit 1 ;; esac; fi;',
    'else',
    markerlessBranch,
    'fi ) || exit $?;',
    'ceruden_cur_root=$(LC_ALL=C stat -c \'%F#%d:%i\' -- "$ceruden_target") || exit $?;',
    'case "$ceruden_cur_root" in \'directory#\'*) ;; *) echo "Refusing to delete non-directory worktree path" >&2; exit 3 ;; esac;',
    'if [ "$ceruden_cur_root" != "$ceruden_root_meta" ]; then exit 4; fi;',
    'if ! LC_ALL=C rmdir -- "$ceruden_target"; then',
    'if LC_ALL=C stat -c \'%F\' -- "$ceruden_target/.git" >/dev/null 2>&1; then exit 4; fi;',
    'ceruden_after_root=$(LC_ALL=C stat -c \'%F#%d:%i\' -- "$ceruden_target" 2>/dev/null || true);',
    'if [ -n "$ceruden_after_root" ] && [ "$ceruden_after_root" != "$ceruden_root_meta" ]; then exit 4; fi;',
    'if [ -n "$(LC_ALL=C ls -A -- "$ceruden_target" 2>/dev/null)" ]; then exit 5; fi;',
    'exit 1;',
    'fi'
  ]
    .filter(Boolean)
    .join(' ')
}
