// Login profiles can rebuild PATH; re-add Ceruden's CLI first and Ceruden's own agent copies last.
export const CERUDEN_CLI_POSIX_PATH_RESTORE = `if [ -n "\${CERUDEN_CLI_BIN_DIR:-}" ]; then
  case "\${PATH:-}" in
    "$CERUDEN_CLI_BIN_DIR"|"$CERUDEN_CLI_BIN_DIR":*) ;;
    *) export PATH="$CERUDEN_CLI_BIN_DIR\${PATH:+:$PATH}" ;;
  esac
fi
if [ -n "\${CERUDEN_MANAGED_AGENT_PATH:-}" ]; then
  case ":\${PATH:-}:" in
    *":$CERUDEN_MANAGED_AGENT_PATH:"*) ;;
    *) export PATH="\${PATH:+$PATH:}$CERUDEN_MANAGED_AGENT_PATH" ;;
  esac
fi`

// Fish equivalent of CERUDEN_CLI_POSIX_PATH_RESTORE; never uses bare fish_add_path (which mutates universal $fish_user_paths).
export const CERUDEN_CLI_FISH_PATH_RESTORE = `if set -q CERUDEN_CLI_BIN_DIR; and test -n "$CERUDEN_CLI_BIN_DIR"
  if not set -q PATH[1]; or test "x$PATH[1]" != "x$CERUDEN_CLI_BIN_DIR"
    set -l _ceruden_path_rest
    for _ceruden_path_entry in $PATH
      if test "x$_ceruden_path_entry" != "x$CERUDEN_CLI_BIN_DIR"
        set -a _ceruden_path_rest "$_ceruden_path_entry"
      end
    end
    set -gx PATH "$CERUDEN_CLI_BIN_DIR" $_ceruden_path_rest
  end
end
if set -q CERUDEN_MANAGED_AGENT_PATH
  for _ceruden_agent_dir in $CERUDEN_MANAGED_AGENT_PATH
    if test -n "$_ceruden_agent_dir"; and not contains -- "$_ceruden_agent_dir" $PATH
      set -gx PATH $PATH "$_ceruden_agent_dir"
    end
  end
end`
