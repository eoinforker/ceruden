---
name: orchestration
description: >-
  Run work in separate Ceruden worker agents and get their results back. Use when
  the user invokes /orchestration, asks for Ceruden workers or supervision
  (monitor, task DAGs, ask/reply, decision gates), or asks to split,
  parallelize or fan out code changes across agents, worktrees or branches;
  use Ceruden workers for those. Also use when the work needs a different agent
  (such as Codex from Claude) or its own Ceruden workspace: "Have Codex (or
  Claude) review this and report back" means an Ceruden worker of that agent.
  Also use when you are a dispatched worker (a prompt with Task and Dispatch
  IDs: ask, worker_done). Unless the user asks for Ceruden workers or a named
  agent, searches, reads and research in your workspace stay with your own
  subagents, even in parallel. Use `ceruden-cli` to hand work off
  with nothing expected back ("hand off", "handover", "give this to another
  agent", "another worktree"), and for terminal control, shell commands,
  worktree management, and reading or waiting on terminals.
---

# Ceruden Orchestration

This discovery stub loads the version-matched guide from the Ceruden executable used for this session.

Never substitute a non-Ceruden subagent tool when the user asked for Ceruden orchestration.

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
CERUDEN skills get orchestration
```

That prints the compact, version-matched guide for the exact binary that will handle your
next commands. It covers the normal local coordinator loop and dispatched-worker
obligations. For a conditional action gate such as remote placement, uncertain release
recovery, or expanded DAG work, load only the reference that gate names with
`CERUDEN skills get orchestration --reference references/<file>.md`
(`--references` lists the names). If that binary rejects `--reference`, run
`CERUDEN skills get orchestration --full` and read the named bundled reference before acting.

Use the selected executable's `--help` for commands or flags the guide does not cover. A
`runtime_unavailable` error is usually transient while Ceruden is busy or restarting: wait a few
seconds and retry the command. Before retrying a command that changes something, check whether
it already took effect, and reuse any request ID the error names. `CERUDEN open` can bring Ceruden's
window to the front over the user's work, so never run it to retry a failed command. Run it only
when the user asks, or when Ceruden is really not running: `CERUDEN status --json` reports
`result.app.running: false` and no `result.app.restarting`, or every command, `CERUDEN status` included, still cannot connect
after about 30 seconds of retries. If a command fails with `runtime_access_denied`, your
sandbox blocked the connection: re-run it with escalated permissions, and do not run
`CERUDEN open` or restart Ceruden. If `skills get` is unknown,
explain that updating Ceruden restores the guide; use `--help` for read-only discovery and do not
guess unsupported commands.
