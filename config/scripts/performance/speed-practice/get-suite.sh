#!/bin/bash
# Fetches and builds the suite; a second run keeps the built helper, whose screen permissions belong to that exact file.
set -euo pipefail
suite=$1
brew install -q oven-sh/bun/bun displayplacer >/dev/null
# The table everyone is compared with; a rehearsal without it still measures.
curl -fsSL --create-dirs --retry 3 --max-time 60 -o "$suite-published.json" https://ademark.dev/results.json || echo "The published table could not be read"
[ -x "$suite/bench/native/bin/ademark-native" ] && exit 0

git clone -q --depth 1 https://github.com/zqkra/ademark "$suite"
# The suite's helper has no bracket keys, and Cmd+Shift+[ steps back a tab.
sed -i '' -e 's/if character.isLetter {/if character.isLetter || "[]".contains(character) {/' \
  -e 's/"z": 0x06,/"z": 0x06, "[": 0x21, "]": 0x1E,/' "$suite/bench/native/Sources/ademark-native/KeyCombo.swift"
bash "$suite/bench/native/build.sh" >/dev/null
