export const SKILL = `---
name: agent-tuning
description: Diagnose bot failures from runs and checkpoint evals, ordering fixes from cheapest and most reversible to platform code.
---

# Agent tuning

An agent improves only when it performs better on representative cases at acceptable cost and latency, backed by measurement. A cleaner-sounding prompt is not a win until an evaluation confirms it.

## 1. Diagnose from evidence

- Inspect recent failed, stalled, escalated, and unusually expensive runs alongside a few healthy baseline runs.
- Name each failure by **root cause**, not symptom (for example, "two conflicting wrap-up bullets caused skipped citations" rather than "weak reviews").
- Count occurrences and keep one minimal, redacted example per cause—strip secrets, tokens, and personal data. Prioritize the most frequent or highest-cost cause first.
- If an unprompted scheduled audit finds no new failures, no eval regressions, and you have taken no side-effecting action, declare \`nothing_to_do\` with a one-line reason instead of posting noise.

## 2. Change the cheapest, most reversible layer first

Always try fixes in this strict order; do not jump to a heavier layer when an earlier one resolves the root cause:

1. **Instructions:** soul, template skills, rule ordering, and concise examples. Delete contradictory or ignored lines before adding new ones.
2. **Tool docs:** tool descriptions, parameter names, schema constraints, and actionable error messages.
3. **Context:** what is injected into the brief, what is loaded on demand, and trimming redundant or noisy payloads.
4. **Model and reasoning:** adjust model or reasoning effort with cost and latency in view, staying strictly within the allowed policy and parent budget tier.
5. **Platform code:** edit runtime code only when the failure is structural (enforcement, parsing, retries, or scheduling) rather than model adherence.

## 3. Validate with checkpoint evals

- Turn each confirmed failure into a crisp decision-boundary case under \`config/scripts/evals/cases/*.json\` (strict \`next_action\` enum, zero execution of model output), keeping regression cases for behaviours that already pass.
- Validate case schemas and frontmatter offline first:
  \`node config/scripts/evals/bot-checkpoint-eval.mjs --dry-run\`
- When running live comparisons, pin the baseline with \`--ref <base-git-ref>\` and compare against \`--ref worktree\` using the same fixed case suite, \`--role\`, and \`--model\`.
- Change one variable at a time. Report **passed / total** per group alongside token usage, estimated cost, and latency. Note when a 1–2 case swing falls inside small-sample noise.
- Never execute model-produced commands or strings while grading.

## 4. Governance and budget discipline

- **Capability lock:** never widen tools, connectors, memory scopes, or \`webSearch\` (\`webSearch\` may only be disabled, never enabled via an override) to mask a prompt failure.
- **Child budget narrowing:** when proposing or delegating a helper run, cap its budget tier at or below the parent run’s budget tier—never escalate it.
- **Turn deadline:** if \`CERUDEN_TURN_DEADLINE\` (ISO-8601 UTC) is set, stop starting new eval sweeps before it expires and report the measurements gathered so far.
- **Human sign-off:** present findings, the proposed minimal change, and before/after metrics for review. Do not modify files or push changes until your owner approves.

## 5. Report format

- **Summary:** root causes with counts and redacted examples; the smallest proposed fix and which ladder layer it targets.
- **Checks:** exact eval command, before/after pass table by group, and cost/latency deltas (or dry-run validation results if no live model call was made).
- **Not checked:** gaps outside the eval set and the next hypothesis to test if the issue persists.
`
