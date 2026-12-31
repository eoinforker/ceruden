/** Leads PATH with the managed WSL CLI after startup files ran; an unusable CLI only warns. */
export const WSL_MANAGED_CLI_PATH_RESTORE = `if [ -n "\${CERUDEN_WSL_CLI_DIR:-}" ]; then
  if [ -x "$CERUDEN_WSL_CLI_DIR/\${CERUDEN_CLI_COMMAND:-}" ]; then
    export PATH="$CERUDEN_WSL_CLI_DIR\${PATH:+:$PATH}"
  else
    printf 'Ceruden CLI unavailable: cannot run %s. Check WSL Windows-drive mount options.\\n' "$CERUDEN_WSL_CLI_DIR/\${CERUDEN_CLI_COMMAND:-}" >&2
  fi
fi`
