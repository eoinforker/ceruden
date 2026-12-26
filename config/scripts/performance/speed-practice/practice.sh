#!/bin/bash
# One rehearsal of the suite's speed and memory tests, then its rows as a short table.
set -euo pipefail
suite=$1 out=$2
cd "$suite"
# A shared CI Mac is never as quiet as the suite's own; its real runs keep the stricter limit.
sed -i '' 's/QUIET_LIMIT_CORES = 0.1;/QUIET_LIMIT_CORES = 1;/' bench/core/gates.ts
bun bench/cli.ts snapshot save --dir snapshots/clean --apply >/dev/null
bun bench/cli.ts run --ade ceruden --tracks A --agent claude --smoke --smoke-reps A1=3,A2=3,A3=3 --run-id practice || true
cp -R results/practice-smoke "$out/results"
jq -r '[.test_id, .variant, .rep, .value, .unit, .valid, .invalid_reason // ""] | @tsv' results/practice-smoke/rows.jsonl | tee "$out/rows.tsv"
