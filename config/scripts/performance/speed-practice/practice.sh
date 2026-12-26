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

# What the slow launches were doing, with every chat the suite made still open.
data="$HOME/Library/Application Support/ceruden"
mkdir "$out/state"
(cd "$data" && find . -name '*.db' -size -30M -not -path '*Cache*' | cpio -pdm "$out/state") || true
node "$(dirname "$0")/explain-launch.mjs" "$out" || true
