---
name: ceruden-cli
description: >-
  Operate Ceruden-managed worktrees, folder contexts, terminals, repos, automations, worktree
  comments, and Ceruden's embedded browser through the `ceruden` CLI. Use when the user says
  "$ceruden-cli", "Ceruden worktree", "child worktree", "spawn codex/claude in a worktree",
  "read/wait/send Ceruden terminal", "handoff" / "handover" / "give this to another agent",
  "ask/tell/message another agent" (including an agent on a paired Ceruden server), or
  "Ceruden browser". Also use for opening, testing, screenshotting, or checking how a local or
  external web page renders while working in Ceruden, unless the user or project names another
  browser tool; plain HTTP or API calls (curl, fetch) do not need it. Prefer it over raw git
  worktree, ad hoc PTYs, or Computer Use when Ceruden state is involved. Use Computer Use only
  when a visible window needs GUI control that a CLI, filesystem, or API cannot do.
---

# Ceruden CLI

This discovery stub loads the version-matched guide from the Ceruden executable used for this session.

## Resolve the CLI for this session

Choose the executable once and reuse it for every later command:

- If the `CERUDEN_CLI_COMMAND` environment variable is set, use its value. Ceruden exports it
  in sessions it starts when it knows their executable, such as WSL terminals and agent
  chats.
- Otherwise, in a dev checkout whose session exposes `CERUDEN_DEV_REPO_ROOT`, use `ceruden-dev`.
- Otherwise, use `ceru`, the installed command on macOS, Linux and Windows. Two exceptions:
  - Inside a WSL distro, the registered command is `ceruden-ide`.
  - On Windows, run `orchestration send` and `orchestration reply` with `ceruden.exe` from the
    same install. The `ceru` wrapper refuses them because cmd.exe can't pass a message body safely.

Below, `CERUDEN` is a placeholder for the executable you resolved. Substitute it before
running anything; do not create a shell variable or run `CERUDEN` literally. This works the
same way in POSIX shells, PowerShell, and cmd.exe.

If the selected executable cannot run, report its exact error and stop. Do not fall through
to another executable, which could silently target a different Ceruden build. Exception: on
Windows, when `CERUDEN_CLI_COMMAND` or `CERUDEN_TERMINAL_HANDLE` is set (Ceruden supplied the
executable), a sandboxed shell that reports it as not recognized or access denied before
Ceruden itself runs cannot read Ceruden's install. Re-run that command, and later Ceruden commands,
with escalated permissions before giving up.

## Load the version-matched guide before running Ceruden commands

```text
CERUDEN skills get ceruden-cli
```

Run `skills get` as shown, without `--json`: `--json` packs the guide into one escaped line.
If your tool cuts the middle out of the guide, read only the missing line range rather than
loading the whole guide again. Prefer `--json` for other commands. Use the selected
executable's `--help` for commands or flags the guide does not cover. A
`runtime_unavailable` error is usually transient while Ceruden is busy or restarting: wait a
few seconds and retry the command. Before retrying a command that changes something, check
whether it already took effect, and reuse any request ID the error names. `CERUDEN open` can
bring Ceruden's window to the front over the user's work, so never run it to retry a failed
command. Run it only when the user asks, or when Ceruden is really not running:
`CERUDEN status --json` reports `result.app.running: false` and no `result.app.restarting`, or every command, `CERUDEN status`
included, still cannot connect after about 30 seconds of retries. If a command fails with
`runtime_access_denied`, your sandbox blocked the connection: re-run it with escalated
permissions, and do not run `CERUDEN open` or restart Ceruden. If `skills get` is unknown, explain
that updating Ceruden restores the guide; use `--help` for read-only discovery and do not guess
unsupported commands.
