---
name: ceruden-emulator
description: >-
  iOS Simulator control from inside Ceruden, with the live device view in Ceruden's
  emulator pane. Use when driving a booted Apple Simulator on macOS: taps,
  gestures, typing, hardware buttons, rotation, and the accessibility tree, or
  when an iOS change needs simulator evidence. For an Android device or emulator
  use the Android emulator skill; build and install the app with xcodebuild or
  simctl first.
license: Apache-2.0
---

# Ceruden Emulator

This discovery stub loads the version-matched guide from the Ceruden executable used for this session.

Prefer Ceruden over raw `serve-sim` or direct `simctl` for simulator control inside Ceruden; it
handles device scoping, helper lifecycle, and worktree context.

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
CERUDEN skills get ceruden-emulator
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
