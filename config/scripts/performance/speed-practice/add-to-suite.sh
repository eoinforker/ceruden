#!/bin/bash
# Installs the newest release build and teaches the throwaway copy of the suite how to drive it.
set -euo pipefail
suite=$1 pictures=$2 here=$(cd "$(dirname "$0")" && pwd)

run=$(gh run list --workflow perient-release.yml --status success --limit 1 --json databaseId --jq '.[0].databaseId')
gh run download "$run" --name release-macos-arm64 --dir "$RUNNER_TEMP/build"
ditto -xk "$(find "$RUNNER_TEMP/build" -name 'ceruden-macos-arm64.zip')" /Applications
/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister -f /Applications/Ceruden.app

cp "$here/ceruden-adapter.ts" "$suite/bench/adapters/ceruden.ts"
sed -i '' -e '1,/^import/s/^import/import { ceruden } from ".\/ceruden.ts";\
import/' -e 's/^\(export \)\{0,1\}const adapters.*{$/&\
  ceruden,/' "$suite/bench/adapters/registry.ts"
cd "$suite"
bun bench/cli.ts adapter install-check ceruden
APP_VERSION=$(defaults read /Applications/Ceruden.app/Contents/Info CFBundleShortVersionString)
APP_SHA256=$(shasum -a 256 /Applications/Ceruden.app/Contents/MacOS/Ceruden | cut -d' ' -f1)
export APP_VERSION APP_SHA256
node "$here/prepare-app.mjs" "$suite" "$pictures"
bun bench/cli.ts profile check ceruden
bun bench/cli.ts adapter check ceruden
