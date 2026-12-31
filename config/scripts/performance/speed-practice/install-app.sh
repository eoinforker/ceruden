#!/bin/bash
# Installs Ceruden from a download address, or without one from the newest release build on CI. Leaves an installed copy be.
set -euo pipefail
[ -d /Applications/Ceruden.app ] && exit 0
folder=$(mktemp -d)
if [ $# -gt 0 ]; then
  curl -fL --progress-bar -o "$folder/ceruden-macos-arm64.zip" "$1"
else
  run=$(gh run list --workflow perient-release.yml --status success --limit 1 --json databaseId --jq '.[0].databaseId')
  gh run download "$run" --name release-macos-arm64 --dir "$folder"
fi
ditto -xk "$(find "$folder" -name 'ceruden-macos-arm64.zip')" /Applications
/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister -f /Applications/Ceruden.app
