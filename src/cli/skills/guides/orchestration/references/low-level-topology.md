# Low-level topology

```text
CERUDEN terminal create --worktree active --title <task_name> --command "<agent_command>" --json
CERUDEN terminal wait --terminal <handle> --for tui-idle --timeout-ms 60000 --json
CERUDEN orchestration dispatch --task <task_id> --to <handle> --inject
```

To give a Task to a terminal or chat Ceruden did not start:

```text
CERUDEN orchestration worker-start --task <task_id> --terminal <handle> --json
```

In a busy chat, a new Task assigned with `dispatch --inject` or
`worker-start --terminal` waits as a card until the current turn ends.
To steer that turn where the provider supports it, use
`CERUDEN orchestration send --to dispatch:<dispatch_id> --subject '<topic>' --body '<message>'`. In cmd.exe use plain words with double quotes, as in `--subject "Update" --body "Please check again"`.
