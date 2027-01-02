#!/bin/bash
# Installs Ceruden from a download address, or this CI run's own build, or the newest release build on CI. Leaves an installed copy be.
set -euo pipefail
[ -d /Applications/Ceruden.app ] && exit 0
folder=$(mktemp -d)
if [ $# -gt 0 ]; then
  curl -fL --progress-bar -o "$folder/ceruden-macos-arm64.zip" "$1"
elif [ -n "${OWN_BUILD_RUN:-}" ]; then
  gh run download "$OWN_BUILD_RUN" -R "$GITHUB_REPOSITORY" --name ceruden-full-mac --dir "$folder"
else
  run=$(gh run list --workflow perient-release.yml --status success --limit 1 --json databaseId --jq '.[0].databaseId')
  gh run download "$run" --name release-macos-arm64 --dir "$folder"
fi
ditto -xk "$(find "$folder" -name 'ceruden-macos-arm64.zip')" /Applications
/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister -f /Applications/Ceruden.app
