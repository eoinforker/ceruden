#!/bin/bash
# Installs Ceruden and teaches the throwaway copy of the suite how to drive it: add-to-suite.sh <suite> <pictures> [prepare script]
set -euo pipefail
suite=$1 pictures=$2 prepare=${3:-prepare-app.mjs} here=$(cd "$(dirname "$0")" && pwd)

bash "$here/install-app.sh"

git -C "$suite" checkout -q bench/adapters/registry.ts
cp "$here/ceruden-adapter.ts" "$suite/bench/adapters/ceruden.ts"
sed -i '' -e '1,/^import/s/^import/import { ceruden } from ".\/ceruden.ts";\
import/' -e 's/^\(export \)\{0,1\}const adapters.*{$/&\
  ceruden,/' "$suite/bench/adapters/registry.ts"
cd "$suite"
bun bench/cli.ts adapter install-check ceruden
APP_VERSION=$(defaults read /Applications/Ceruden.app/Contents/Info CFBundleShortVersionString)
opens=$(defaults read /Applications/Ceruden.app/Contents/Info CFBundleExecutable)
APP_SHA256=$(shasum -a 256 "/Applications/Ceruden.app/Contents/MacOS/$opens" | cut -d' ' -f1)
export APP_VERSION APP_SHA256
node "$here/$prepare" "$suite" "$pictures"
bun bench/cli.ts profile check ceruden
bun bench/cli.ts adapter check ceruden
