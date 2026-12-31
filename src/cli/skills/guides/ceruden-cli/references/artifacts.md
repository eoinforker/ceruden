<!-- host-capability: artifact-publishing -->

# Artifact commands

The publish gate, explicit-intent rule, and denial recovery are in the guide body.

```text
CERUDEN artifacts share <file> --json
CERUDEN artifacts update <file> --json
CERUDEN artifacts unshare <file> --json
CERUDEN artifacts list [--cursor <cursor>] --json
CERUDEN artifacts delete <id> --json
```

- `share`, `update`, and `unshare` accept `.html`, `.htm`, `.md`, and `.markdown` files.
- `share` saves the returned edit token in the active Ceruden profile and never includes it
  in CLI output. `update` and `unshare` look up that record by the resolved local file
  path, so use the same path and Ceruden profile that originally shared the file.
- `list` returns one page of artifacts owned by the signed-in account. If JSON output has
  `nextCursor`, pass it back with `--cursor <cursor>`. `delete <id>` deletes an account-owned
  artifact by the id returned from `list`; it does not need the original local file or its
  edit-token record.
- Relative HTML assets are not uploaded. Share a self-contained HTML file or use absolute
  asset URLs.
- If an upload exceeds the CLI transport limit, use the browser upload page as directed
  by the error.
- For local or staging development, `--api-url <url>` overrides the artifact service;
  `CERUDEN_ARTIFACTS_API_URL` provides the same override for the session.
- `CERUDEN_CLOUD_AUTH_TOKEN` is a development-only authentication override. Prefer the active
  Ceruden profile's normal PropelAuth session and never expose the token in logs or agent output.

<!-- /host-capability -->
