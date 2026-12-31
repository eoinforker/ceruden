// Clear the launching terminal’s inherited Ceruden identity so test branches depend on fixture env, not which agent launched runner.
// Clear the launching terminal's identity too: macOS /etc/zshrc and /etc/bashrc source /etc/{zsh,bash}rc_$TERM_PROGRAM.
for (const name of [
  'CERUDEN_AGENT_SESSION_ID',
  'CERUDEN_STRUCTURED_SESSION',
  'CERUDEN_WORKTREE_ID',
  'CERUDEN_WORKSPACE_ID',
  'CERUDEN_RUNTIME_SOURCE_ID',
  'CERUDEN_RUNTIME_SOURCE_INCARNATION',
  'CERUDEN_RUNTIME_SOURCE_PROFILE_PATH',
  'TERM_PROGRAM',
  'TERM_PROGRAM_VERSION',
  'TERM_SESSION_ID'
]) {
  delete process.env[name]
}
