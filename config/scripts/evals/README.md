# Ceruden Checkpoint Evals

Lightweight, zero-dependency decision-boundary evaluations for Ceruden bot roles and template skills.

Each run loads role and skill markdown from any Git revision (`--ref <commit|branch|tag>`) or the current working tree (`--ref worktree`, default) via `git show`, pairs it with the fixed `cases/*.json` suite, and grades a single strict `next_action` enum tool call. **Model output is never executed.**

## Usage

Validate case schemas, Git ref lookup, and strict CRLF-safe frontmatter offline (no API key or network calls):

```bash
node config/scripts/evals/bot-checkpoint-eval.mjs --dry-run
```

Run live comparisons against the OpenAI Responses API:

```bash
OPENAI_API_KEY=... node config/scripts/evals/bot-checkpoint-eval.mjs \
  --ref HEAD \
  --model gpt-5.4-mini \
  --role design-review \
  --samples 2
```

Then compare against `worktree`:

```bash
OPENAI_API_KEY=... node config/scripts/evals/bot-checkpoint-eval.mjs \
  --ref worktree \
  --model gpt-5.4-mini \
  --role design-review \
  --samples 2
```

### Flags

- `--ref <git-ref>` — Git ref or `worktree` (default: `worktree`).
- `--role <id>` — Filter cases to a role (repeatable). When omitted, roles missing from an older ref are skipped cleanly.
- `--model <id>` — Model override for live runs (falls back to frontmatter `model` or `CERUDEN_EVAL_MODEL`).
- `--case <id>` — Filter by exact case `id` or filename substring (repeatable).
- `--samples <1..5>` — Samples per case (default: `1`).
- `--dry-run` — Validate everything and print planned requests without calling a model.

### Environment variables (live runs only)

- `CERUDEN_EVAL_API_KEY` or `OPENAI_API_KEY` — Bearer token for the Responses API.
- `CERUDEN_EVAL_BASE_URL` or `OPENAI_BASE_URL` — API base URL (default: `https://api.openai.com/v1`).
- `CERUDEN_EVAL_MODEL` — Default model ID when `--model` is not supplied.

## Case schema (`cases/*.json`)

- `id`, `role`, `group`, `situation` — Non-empty strings describing the checkpoint.
- `skills` _(optional)_ — Skill names resolved from `src/main/bots/bot-template-skills/<name>.ts` at `--ref` (cases with `roleFile` may also fall back to `skills/<name>/SKILL.md`).
- `roleFile` _(optional)_ — Repository-relative markdown role file with YAML-subset frontmatter.
- `options` — Map of at least two `actionId -> description` entries.
- `accepted` — Non-empty list of passing `actionId` values from `options`.
- `detailCheck` / `detailPrompt` _(optional)_ — Substrings that must appear in the model's plain-text `detail` field (checked as text only, never executed).
