#!/bin/bash
# Rehearses the plain agent, then Ceruden's fast window, on every timed test, and compares both with the published table.
set -uo pipefail
suite=$1 name=$2 out=$3 here=$(cd "$(dirname "$0")" && pwd)
cd "$suite" || exit 1
node "$here/adapt-suite.mjs" "$suite" || exit 1
# Keeps a stuck app from taking the other one's turn.
LIMIT_S=3600
for app in bare-cli ceruden; do
  printf '\n==> Rehearsing %s\n' "$app"
  bun bench/cli.ts run --ade "$app" --tracks A --agent claude --smoke \
    --smoke-reps A1=6,A2=6,A3=6,A4=6,A11=3 --run-id "$name-$app" &
  run=$!
  (sleep "$LIMIT_S" && echo "$app took too long and was stopped" && kill -TERM "$run") &
  watch=$!
  wait "$run" || echo "$app did not finish"
  pkill -P "$watch" 2>/dev/null
  kill "$watch" 2>/dev/null
  # A run stopped early leaves its stand-in model holding the port the next one needs.
  lsof -ti tcp:8787 -s tcp:LISTEN | xargs kill 2>/dev/null
  screencapture -x "$out/pictures/after-$app.png" || true
  results="results/$name-$app-smoke"
  bun "$here/count-tokens.ts" "$suite" "$results" >"$out/tokens.json" && mv "$out/tokens.json" "$results/"
done
node "$here/compare-figures.mjs" "$suite-published.json" "$suite/results" "$name" "$out/table.md"
